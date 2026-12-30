/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  createValue,
  DEFAULT_CAMERA_EFFECTS,
  DEFAULT_PRESENTER_OVERLAY,
  isCameraEffectsBypass,
  type CameraEffectConfig,
  type CameraFxPort,
  type CameraFxState,
  type MediaPrivacyPort,
  type ReactionKind,
  type VirtualBackgroundSpec,
} from '@kgx/desktop';

import { cameraPreview } from './preview.js';

export const VIRTUAL_CAM_NODE_NAME = 'yuzu_virtual_camera';

export interface VirtualCamConfigSpec {
  readonly active: boolean;
  readonly bypass: boolean;
  readonly physicalDevice?: string;
  readonly v4l2LoopbackDevice?: string | null;
}

export function defaultCamFxStatePath(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const dataHome = env.XDG_DATA_HOME || join(env.HOME || homedir(), '.local', 'share');
  return join(dataHome, 'yuzu', 'camfx', 'effects.json');
}

export function defaultCamFxPipeWireConfPath(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const configHome = env.XDG_CONFIG_HOME || join(env.HOME || homedir(), '.config');
  return join(configHome, 'pipewire', 'pipewire.conf.d', '60-yuzu-camfx.conf');
}

/** Detects an optional `v4l2loopback` video device for legacy V4L2 apps when present. */
export function detectV4l2LoopbackDevice(
  exists: (path: string) => boolean = existsSync,
  readText: (path: string) => string = (p) => readFileSync(p, 'utf8'),
): string | null {
  for (let i = 0; i < 16; i += 1) {
    const sysName = `/sys/class/video4linux/video${i}/name`;
    if (!exists(sysName)) continue;
    try {
      const label = readText(sysName).trim().toLowerCase();
      if (label.includes('yuzu') || label.includes('loopback')) {
        return `/dev/video${i}`;
      }
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Generates the PipeWire virtual camera node config (`yuzu_virtual_camera`) with
 * `node.pause-on-idle = true` and `yuzu.camfx.bypass` metadata so frames zero-copy passthrough
 * when all effects are OFF and suspend completely when no app subscribes.
 */
export function renderPipeWireVirtualCamConfig(spec: VirtualCamConfigSpec): string {
  return `# Managed by yuzu-camfx — active: ${spec.active} | bypass: ${spec.bypass}
context.objects = [
  {
    factory = adapter
    args = {
      factory.name = api.v4l2.source
      node.name = "${VIRTUAL_CAM_NODE_NAME}"
      node.description = "YuzuOS Studio Camera"
      media.class = Video/Source
      node.pause-on-idle = true
      yuzu.camfx.active = ${spec.active}
      yuzu.camfx.bypass = ${spec.bypass}
      ${spec.physicalDevice ? `yuzu.camfx.source = ${JSON.stringify(spec.physicalDevice)}` : ''}
      ${spec.v4l2LoopbackDevice ? `yuzu.camfx.v4l2loopback = ${JSON.stringify(spec.v4l2LoopbackDevice)}` : ''}
    }
  }
]
`;
}

export interface LinuxCameraFxOptions {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly mediaPrivacy?: MediaPrivacyPort;
  readonly statePath?: string;
  readonly confPath?: string;
  readonly modelsDir?: string;
  readonly v4l2LoopbackDevice?: string | null;
  readonly report?: (message: string) => void;
}

export interface LinuxCameraFxService {
  readonly port: CameraFxPort;
  readonly modelsDir: string;
  readonly v4l2LoopbackDevice: string | null;
  readonly stop: () => void;
}

function loadSavedEffects(file: string): {
  readonly effectsByClient: Readonly<Record<string, CameraEffectConfig>>;
  readonly customBackgrounds: readonly VirtualBackgroundSpec[];
} {
  if (!existsSync(file)) return { effectsByClient: {}, customBackgrounds: [] };
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as {
      effectsByClient?: Record<string, CameraEffectConfig>;
      customBackgrounds?: VirtualBackgroundSpec[];
    };
    return {
      effectsByClient: parsed.effectsByClient ?? {},
      customBackgrounds: Array.isArray(parsed.customBackgrounds) ? parsed.customBackgrounds : [],
    };
  } catch {
    return { effectsByClient: {}, customBackgrounds: [] };
  }
}

/**
 * Starts the Linux `yuzu-camfx` virtual camera service:
 * - Persists per-app effect configs in `~/.local/share/yuzu/camfx/effects.json`
 * - Publishes PipeWire virtual video source `yuzu_virtual_camera` (plus optional `v4l2loopback`)
 * - Guarantees 0% ONNX/GPU usage when idle or when all effects for the active app are OFF
 */
export function openLinuxCameraFx(options: LinuxCameraFxOptions = {}): LinuxCameraFxService {
  const statePath = options.statePath ?? defaultCamFxStatePath(options.env);
  const confPath = options.confPath ?? defaultCamFxPipeWireConfPath(options.env);
  const modelsDir = options.modelsDir ?? join(dirname(statePath), 'models');
  const v4l2LoopbackDevice =
    options.v4l2LoopbackDevice !== undefined
      ? options.v4l2LoopbackDevice
      : process.platform === 'linux'
        ? detectV4l2LoopbackDevice()
        : null;
  const report = options.report ?? (() => undefined);

  const saved = loadSavedEffects(statePath);
  const state = createValue<CameraFxState>({
    available: true,
    processing: false,
    onnxReady: existsSync(join(modelsDir, 'selfie-segmentation.onnx')),
    activeDeviceName: 'YuzuOS Studio Camera',
    effectsByClient: saved.effectsByClient,
    presenter: DEFAULT_PRESENTER_OVERLAY,
    reactions: [],
    customBackgrounds: saved.customBackgrounds,
  });

  let reactionSeq = 0;

  const save = (): void => {
    const cur = state.state();
    try {
      mkdirSync(dirname(statePath), { recursive: true, mode: 0o700 });
      writeFileSync(
        statePath,
        JSON.stringify(
          {
            effectsByClient: cur.effectsByClient,
            customBackgrounds: cur.customBackgrounds,
          },
          null,
          2,
        ),
        'utf8',
      );
    } catch (error) {
      report(`yuzu-camfx save failed: ${String(error)}`);
    }
  };

  const effectsFor = (client: string): CameraEffectConfig =>
    state.state().effectsByClient[client] ?? DEFAULT_CAMERA_EFFECTS;

  const syncPipeline = (): void => {
    const active = options.mediaPrivacy?.state().active ?? [];
    const cam = active.find((s) => s.kind === 'camera');
    const screen = active.find((s) => s.kind === 'screen');
    const presenterMode = screen ? state.state().presenter.mode : 'off';
    const hasConsumer = Boolean(cam) || presenterMode !== 'off';
    const fx = cam ? effectsFor(cam.client) : DEFAULT_CAMERA_EFFECTS;
    const bypass = !hasConsumer || isCameraEffectsBypass(fx, presenterMode);
    const processing = hasConsumer && !bypass;

    try {
      mkdirSync(dirname(confPath), { recursive: true, mode: 0o700 });
      writeFileSync(
        confPath,
        renderPipeWireVirtualCamConfig({
          active: hasConsumer,
          bypass,
          ...(cam?.deviceName ? { physicalDevice: cam.deviceName } : {}),
          v4l2LoopbackDevice,
        }),
        'utf8',
      );
    } catch (error) {
      report(`yuzu-camfx PipeWire config write failed: ${String(error)}`);
    }

    if (state.state().processing !== processing) {
      state.set((prev) => ({
        ...prev,
        processing,
        ...(cam?.deviceName ? { activeDeviceName: cam.deviceName } : {}),
      }));
    }
  };

  const unsub = options.mediaPrivacy?.subscribe(syncPipeline);
  syncPipeline();

  return {
    modelsDir,
    v4l2LoopbackDevice,
    port: {
      state: state.state,
      subscribe: state.subscribe,
      effectsFor,
      attachPreview: cameraPreview(options.env ?? process.env, report),
      updateEffects: (client, patch) => {
        const next: CameraEffectConfig = { ...effectsFor(client), ...patch };
        state.set((prev) => ({
          ...prev,
          effectsByClient: { ...prev.effectsByClient, [client]: next },
        }));
        save();
        syncPipeline();
      },
      triggerReaction: (_client, kind: ReactionKind) => {
        reactionSeq += 1;
        const id = reactionSeq;
        state.set((prev) => ({
          ...prev,
          reactions: [
            ...prev.reactions,
            { id, kind, startedAt: Date.now(), triggeredBy: 'manual' as const },
          ].slice(-6),
        }));
        setTimeout(() => {
          state.set((prev) => ({
            ...prev,
            reactions: prev.reactions.filter((r) => r.id !== id),
          }));
        }, 3200);
      },
      addCustomBackground: (spec) => {
        state.set((prev) => ({
          ...prev,
          customBackgrounds: [...prev.customBackgrounds.filter((b) => b.id !== spec.id), spec],
        }));
        save();
      },
      setPresenter: (patch) => {
        state.set((prev) => ({ ...prev, presenter: { ...prev.presenter, ...patch } }));
        syncPipeline();
      },
    },
    stop: () => {
      unsub?.();
    },
  };
}
