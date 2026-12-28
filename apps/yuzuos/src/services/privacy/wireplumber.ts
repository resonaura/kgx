/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { isEntryAllowed, type TccEntry, type TccService } from '@kgx/desktop';

const execFileAsync = promisify(execFile);

export type PipeWireRunner = (
  command: 'pw-dump' | 'pw-cli',
  args: readonly string[],
) => Promise<string>;

const defaultRunner: PipeWireRunner = async (command, args) =>
  (await execFileAsync(command, [...args], { env: { ...process.env, LC_ALL: 'C' } })).stdout;

export interface WirePlumberAccessOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly runner?: PipeWireRunner;
  readonly policyPath?: string;
  readonly report?: (message: string) => void;
}

export function defaultWirePlumberPolicyPath(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const configHome = env.XDG_CONFIG_HOME || join(env.HOME || homedir(), '.config');
  return join(configHome, 'wireplumber', 'wireplumber.conf.d', '60-yuzu-tcc.conf');
}

const PORTAL_SERVICES: ReadonlySet<TccService> = new Set([
  'camera',
  'microphone',
  'screen-recording',
  'system-audio-only',
]);

/**
 * Generates a WirePlumber SPA-JSON portal access policy restricting Camera, Microphone,
 * and ScreenCast PipeWire nodes to clients explicitly authorized in `yuzu-tccd`.
 */
export function renderWirePlumberTccPolicy(entries: readonly TccEntry[]): string {
  const allowedCamera = entries
    .filter((e) => e.service === 'camera' && isEntryAllowed(e))
    .map((e) => e.client);
  const allowedMic = entries
    .filter((e) => e.service === 'microphone' && isEntryAllowed(e))
    .map((e) => e.client);
  const allowedScreen = entries
    .filter(
      (e) =>
        (e.service === 'screen-recording' || e.service === 'system-audio-only') &&
        isEntryAllowed(e),
    )
    .map((e) => e.client);

  const rule = (appId: string, mediaClasses: readonly string[]): string =>
    `  {\n    matches = [ { pipewire.access.portal.app_id = ${JSON.stringify(appId)} } ]\n    actions = {\n      update-props = {\n        yuzu.tcc.allowed-classes = ${JSON.stringify(mediaClasses.join(','))}\n      }\n    }\n  }`;

  const byApp = new Map<string, Set<string>>();
  const add = (id: string, cls: string): void => {
    const set = byApp.get(id) ?? new Set<string>();
    set.add(cls);
    byApp.set(id, set);
  };
  for (const id of allowedCamera) add(id, 'Video/Source');
  for (const id of allowedMic) add(id, 'Audio/Source');
  for (const id of allowedScreen) {
    add(id, 'Video/Source:ScreenCast');
    add(id, 'Audio/Source:Loopback');
  }

  const rules = [...byApp.entries()].map(([id, classes]) => rule(id, [...classes]));
  return [
    '# Managed by yuzu-tccd — WirePlumber PipeWire Portal Access Control',
    'access.rules = [',
    '  {',
    '    matches = [ { pipewire.access = "portal" } ]',
    '    actions = {',
    '      update-props = {',
    '        default_permissions = "rx"',
    '        yuzu.tcc.enforce = true',
    '      }',
    '    }',
    '  }',
    ...rules,
    ']',
    '',
  ].join('\n');
}

interface PwNodeSummary {
  readonly id: number;
  readonly type: string;
  readonly props: Readonly<Record<string, unknown>>;
}

function parsePwObjects(dumpJson: string): readonly PwNodeSummary[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(dumpJson);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: PwNodeSummary[] = [];
  for (const item of parsed) {
    if (typeof item !== 'object' || item === null) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'number' ? obj.id : -1;
    const type = typeof obj.type === 'string' ? obj.type : '';
    const info =
      typeof obj.info === 'object' && obj.info !== null
        ? (obj.info as Record<string, unknown>)
        : {};
    const props =
      typeof info.props === 'object' && info.props !== null
        ? (info.props as Record<string, unknown>)
        : {};
    if (id >= 0) out.push({ id, type, props });
  }
  return out;
}

function matchesClient(props: Readonly<Record<string, unknown>>, client: string): boolean {
  const candidates = [
    props['pipewire.access.portal.app_id'],
    props['application.id'],
    props['application.name'],
    props['application.process.binary'],
  ]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .map((v) => v.toLowerCase());
  const needle = client.toLowerCase();
  const tail = needle.split('.').at(-1) ?? needle;
  return candidates.some((c) => c === needle || c === tail || c.endsWith(`/${tail}`));
}

function matchesService(props: Readonly<Record<string, unknown>>, service: TccService): boolean {
  const mediaClass = String(props['media.class'] ?? '');
  if (service === 'camera') {
    return mediaClass.startsWith('Stream/Input/Video') || mediaClass === 'Video/Source';
  }
  if (service === 'microphone') {
    return mediaClass.startsWith('Stream/Input/Audio') || mediaClass === 'Audio/Source';
  }
  if (service === 'screen-recording' || service === 'system-audio-only') {
    const role = String(props['media.role'] ?? '').toLowerCase();
    return (
      role === 'screen' ||
      role === 'capture' ||
      mediaClass.startsWith('Stream/Input/Video') ||
      mediaClass.startsWith('Stream/Input/Audio')
    );
  }
  return false;
}

export interface WirePlumberAccessController {
  /** Persists the current WirePlumber portal access policy file. */
  readonly syncPolicy: (entries: readonly TccEntry[]) => void;
  /**
   * Immediately cuts off any active PipeWire streams belonging to `client` for `service`
   * when permission is revoked in Settings or `yuzu-tcc`.
   * Returns the list of destroyed PipeWire object IDs.
   */
  readonly revokeActiveStreams: (client: string, service: TccService) => Promise<readonly number[]>;
}

export function createWirePlumberAccessController(
  options: WirePlumberAccessOptions = {},
): WirePlumberAccessController {
  const runner = options.runner ?? defaultRunner;
  const policyPath = options.policyPath ?? defaultWirePlumberPolicyPath(options.env);
  const report = options.report ?? (() => undefined);

  const syncPolicy = (entries: readonly TccEntry[]): void => {
    try {
      mkdirSync(dirname(policyPath), { recursive: true, mode: 0o700 });
      writeFileSync(policyPath, renderWirePlumberTccPolicy(entries), 'utf8');
    } catch (error) {
      report(`WirePlumber TCC policy write failed: ${String(error)}`);
    }
  };

  const revokeActiveStreams = async (
    client: string,
    service: TccService,
  ): Promise<readonly number[]> => {
    if (!PORTAL_SERVICES.has(service)) return [];
    let dump: string;
    try {
      dump = await runner('pw-dump', []);
    } catch (error) {
      report(`PipeWire revoke inspection failed: ${String(error)}`);
      return [];
    }
    const objects = parsePwObjects(dump);
    const toDestroy: number[] = [];
    for (const obj of objects) {
      if (obj.type !== 'PipeWire:Interface:Node') continue;
      if (matchesClient(obj.props, client) && matchesService(obj.props, service)) {
        toDestroy.push(obj.id);
      }
    }
    const destroyed: number[] = [];
    for (const id of toDestroy) {
      try {
        await runner('pw-cli', ['destroy', String(id)]);
        destroyed.push(id);
      } catch (error) {
        report(`PipeWire destroy node ${id} failed: ${String(error)}`);
      }
    }
    return destroyed;
  };

  return { syncPolicy, revokeActiveStreams };
}
