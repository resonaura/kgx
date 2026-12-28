/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import {
  createValue,
  MIC_MODES,
  type AudioFxPort,
  type AudioFxState,
  type AudioInputDevice,
  type MediaPrivacyPort,
  type MicMode,
} from '@kgx/desktop';
import {
  defaultAudioFxConfPath,
  MANAGED_MIC_NODE_NAME,
  probeVoiceIsolationBackend,
  renderPipeWireAudioFxConfig,
  type VoiceIsolationProbeResult,
} from './filter-chain.js';

const execFileAsync = promisify(execFile);

export type AudioFxCommandRunner = (
  command: 'pactl' | 'pw-cli' | 'systemctl',
  args: readonly string[],
) => Promise<string>;

const defaultRunner: AudioFxCommandRunner = async (command, args) =>
  (await execFileAsync(command, [...args], { env: { ...process.env, LC_ALL: 'C' } })).stdout;

export interface LinuxAudioFxOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly mediaPrivacy?: MediaPrivacyPort;
  readonly modesPath?: string;
  readonly confPath?: string;
  readonly probe?: VoiceIsolationProbeResult;
  readonly runner?: AudioFxCommandRunner;
  readonly report?: (message: string) => void;
}

export interface LinuxAudioFxService {
  readonly port: AudioFxPort;
  readonly probe: VoiceIsolationProbeResult;
  readonly refreshDevices: () => Promise<void>;
  readonly stop: () => void;
}

function defaultModesPath(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const dataHome = env.XDG_DATA_HOME || join(env.HOME || homedir(), '.local', 'share');
  return join(dataHome, 'yuzu', 'audiofx', 'modes.json');
}

function loadModes(file: string): Readonly<Record<string, MicMode>> {
  if (!existsSync(file)) return {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, MicMode> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && (MIC_MODES as readonly string[]).includes(v)) {
        out[k] = v as MicMode;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function parseAudioInputDevices(
  sourcesJson: string,
  defaultSource: string,
): readonly AudioInputDevice[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(sourcesJson);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const devices: AudioInputDevice[] = [];
  for (const item of parsed) {
    if (typeof item !== 'object' || item === null) continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name : '';
    if (!name || name.endsWith('.monitor') || name.startsWith(MANAGED_MIC_NODE_NAME)) continue;
    const desc = typeof obj.description === 'string' && obj.description ? obj.description : name;
    devices.push({
      id: name,
      name: desc,
      selected: name === defaultSource,
    });
  }
  if (devices.length > 0 && !devices.some((d) => d.selected)) {
    const first = devices[0]!;
    devices[0] = { ...first, selected: true };
  }
  return devices;
}

/**
 * Starts the Linux `yuzu-audiofx` PipeWire `filter-chain` controller:
 * - Persists Mic Modes per application in `~/.local/share/yuzu/audiofx/modes.json`
 * - Writes `~/.config/pipewire/pipewire.conf.d/60-yuzu-audiofx.conf` for clickless virtual mic switching
 * - Enforces zero idle overhead (`processing: false` when no mic clients are active)
 */
export async function openLinuxAudioFx(
  options: LinuxAudioFxOptions = {},
): Promise<LinuxAudioFxService> {
  const runner = options.runner ?? defaultRunner;
  const probe = options.probe ?? probeVoiceIsolationBackend();
  const modesPath = options.modesPath ?? defaultModesPath(options.env);
  const confPath = options.confPath ?? defaultAudioFxConfPath(options.env);
  const report = options.report ?? (() => undefined);

  const state = createValue<AudioFxState>({
    available: true,
    processing: false,
    backend: 'bypass',
    level: 0,
    devices: [],
    modesByClient: loadModes(modesPath),
  });

  const saveModes = (): void => {
    try {
      mkdirSync(dirname(modesPath), { recursive: true, mode: 0o700 });
      writeFileSync(modesPath, JSON.stringify(state.state().modesByClient, null, 2), 'utf8');
    } catch (error) {
      report(`yuzu-audiofx save modes failed: ${String(error)}`);
    }
  };

  const applyFilterChain = (mode: MicMode): void => {
    const selectedDevice = state.state().devices.find((d) => d.selected)?.id;
    const conf = renderPipeWireAudioFxConfig({
      mode,
      probe,
      ...(selectedDevice ? { targetPhysicalSource: selectedDevice } : {}),
    });
    try {
      mkdirSync(dirname(confPath), { recursive: true, mode: 0o700 });
      writeFileSync(confPath, conf, 'utf8');
    } catch (error) {
      report(`yuzu-audiofx filter-chain config write failed: ${String(error)}`);
    }
  };

  const modeFor = (client: string): MicMode => state.state().modesByClient[client] ?? 'standard';

  const syncWithActiveClients = (): void => {
    const activeMics = (options.mediaPrivacy?.state().active ?? []).filter(
      (s) => s.kind === 'microphone',
    );
    const front = activeMics[0];
    if (!front) {
      if (state.state().processing || state.state().level !== 0) {
        state.set((prev) => ({ ...prev, processing: false, backend: 'bypass', level: 0 }));
      }
      return;
    }
    const mode = modeFor(front.client);
    applyFilterChain(mode);
    state.set((prev) => ({
      ...prev,
      processing: mode !== 'wide-spectrum',
      backend: mode === 'voice-isolation' ? probe.backend : 'bypass',
    }));
  };

  const refreshDevices = async (): Promise<void> => {
    try {
      const [sources, def] = await Promise.all([
        runner('pactl', ['-f', 'json', 'list', 'sources']),
        runner('pactl', ['get-default-source']),
      ]);
      const devices = parseAudioInputDevices(sources, def.trim());
      state.set((prev) => ({ ...prev, available: true, devices }));
    } catch (error) {
      report(`yuzu-audiofx device discovery: ${String(error)}`);
    }
  };

  await refreshDevices();
  const unsubMedia = options.mediaPrivacy?.subscribe(syncWithActiveClients);
  syncWithActiveClients();

  return {
    probe,
    refreshDevices,
    port: {
      state: state.state,
      subscribe: state.subscribe,
      modeFor,
      setMode: (client, mode) => {
        state.set((prev) => ({
          ...prev,
          modesByClient: { ...prev.modesByClient, [client]: mode },
        }));
        saveModes();
        applyFilterChain(mode);
        syncWithActiveClients();
      },
      selectDevice: (deviceId) => {
        state.set((prev) => ({
          ...prev,
          devices: prev.devices.map((d) => ({ ...d, selected: d.id === deviceId })),
        }));
        void runner('pactl', ['set-default-source', deviceId]).catch((error) =>
          report(`yuzu-audiofx selectDevice: ${String(error)}`),
        );
        syncWithActiveClients();
      },
    },
    stop: () => {
      unsubMedia?.();
    },
  };
}
