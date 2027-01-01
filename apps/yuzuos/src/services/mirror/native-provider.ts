/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createValue } from '@kgx/desktop';
import {
  INITIAL_MIRROR_STATE,
  TRANSPORT_LABELS,
  type MirrorDevice,
  type MirrorFrame,
  type MirrorInputEvent,
  type MirrorOrientation,
  type MirrorPhase,
  type MirrorProvider,
  type MirrorState,
  type MirrorTransportMode,
} from '@kgx/desktop/programs';
import { systemFolder } from '../../apps/folders.js';
import { createUnixRpcClient, probeUnixSocket, yuzuRuntimeSocket } from '../continuity/ipc.js';

function defaultMirrordBin(env: NodeJS.ProcessEnv): string {
  const fromSystem = systemFolder(env, 'dist/daemons/yuzu-mirrord');
  const hereUrl: string | undefined = import.meta.url;
  const here = hereUrl ? dirname(fileURLToPath(hereUrl)) : undefined;
  const candidates = [
    ...(fromSystem ? [fromSystem] : []),
    ...(here
      ? [
          resolve(here, '../../../dist/daemons/yuzu-mirrord'),
          resolve(here, '../../daemons/yuzu-mirrord'),
        ]
      : []),
    '/usr/libexec/yuzu-mirrord',
  ];
  return candidates.find((p) => existsSync(p)) ?? candidates[0]!;
}

function mapDevice(raw: Record<string, unknown>): MirrorDevice {
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? 'Phone'),
    model: String(raw.model ?? ''),
    osVersion: String(raw.os_version ?? ''),
    udid: String(raw.udid ?? ''),
    transport: (String(raw.transport ?? 'auto') as MirrorTransportMode) || 'auto',
    ...(typeof raw.address === 'string' && raw.address ? { address: raw.address } : {}),
    ...(typeof raw.usb_mux_id === 'number' ? { usbMuxId: raw.usb_mux_id } : {}),
    pairedWifi: Boolean(raw.paired_wifi),
    supportsCoreDevice: Boolean(raw.supports_coredevice),
    supportsMultitouch: Boolean(raw.supports_multitouch),
    ...(typeof raw.esp32_port === 'string' && raw.esp32_port ? { esp32Port: raw.esp32_port } : {}),
  };
}

function mapState(raw: Record<string, unknown>, prev: MirrorState): MirrorState {
  const activeTransport =
    typeof raw.active_transport === 'string' ? (raw.active_transport as MirrorTransportMode) : null;
  const activeDev =
    typeof raw.active_device === 'object' && raw.active_device !== null
      ? mapDevice(raw.active_device as Record<string, unknown>)
      : null;
  const devices = Array.isArray(raw.devices)
    ? raw.devices
        .filter((d): d is Record<string, unknown> => typeof d === 'object' && d !== null)
        .map(mapDevice)
    : prev.devices;
  const requestedMode = String(raw.requested_mode ?? prev.requestedMode) as MirrorTransportMode;
  return {
    phase: (String(raw.phase ?? prev.phase) as MirrorPhase) || 'disconnected',
    requestedMode,
    activeTransport,
    activeTransportLabel:
      typeof raw.active_transport_label === 'string'
        ? raw.active_transport_label
        : activeTransport
          ? TRANSPORT_LABELS[activeTransport]
          : 'Disconnected',
    activeDevice: activeDev,
    devices,
    orientation: raw.orientation === 'landscape' ? 'landscape' : 'portrait',
    aspectRatio: typeof raw.aspect_ratio === 'number' ? raw.aspect_ratio : prev.aspectRatio,
    audioMuted: typeof raw.audio_muted === 'boolean' ? raw.audio_muted : prev.audioMuted,
    audioVolume: typeof raw.audio_volume === 'number' ? raw.audio_volume : prev.audioVolume,
    audioSink: typeof raw.audio_sink === 'string' ? raw.audio_sink : prev.audioSink,
    hwDecoder: typeof raw.hw_decoder === 'string' ? raw.hw_decoder : prev.hwDecoder,
    bleHidAdvertising: Boolean(raw.ble_hid_advertising),
    bleHidConnected: Boolean(raw.ble_hid_connected),
    airplayName: typeof raw.airplay_name === 'string' ? raw.airplay_name : prev.airplayName,
    airplayPort: typeof raw.airplay_port === 'number' ? raw.airplay_port : prev.airplayPort,
    esp32Detected: typeof raw.esp32_detected === 'string' ? raw.esp32_detected : null,
    latencyMs: typeof raw.latency_ms === 'number' ? raw.latency_ms : 0,
    fps: typeof raw.fps === 'number' ? raw.fps : 0,
    daemonOnline: true,
    ...(typeof raw.error === 'string' && raw.error ? { error: raw.error } : {}),
  };
}

/**
 * Live Linux `MirrorProvider` bound directly to `$XDG_RUNTIME_DIR/yuzu/mirrord.sock`.
 * Auto-launches `yuzu-mirrord` if not yet running and surfaces real daemon errors (zero silent mocks).
 */
export function createNativeMirrorProvider(
  env: NodeJS.ProcessEnv = process.env,
  report: (message: string) => void = (m) => console.error(`Phone Mirror: ${m}`),
): MirrorProvider {
  const socketPath = yuzuRuntimeSocket('mirrord.sock', 'YUZU_MIRRORD_SOCKET', env);
  const binaryPath = env.YUZU_MIRRORD_BIN?.trim() || defaultMirrordBin(env);

  const ensureRunning = async (): Promise<boolean> => {
    if (await probeUnixSocket(socketPath)) return true;
    if (!existsSync(binaryPath)) return false;
    try {
      const child = spawn(binaryPath, [], {
        env: { ...env, YUZU_MIRRORD_SOCKET: socketPath },
        detached: true,
        stdio: 'ignore',
      });
      child.once('error', (err) => report(`Phone Mirror: ${err.message}`));
      child.unref();
    } catch {
      return false;
    }
    for (let i = 0; i < 20; i += 1) {
      await new Promise((r) => setTimeout(r, 120));
      if (await probeUnixSocket(socketPath)) return true;
    }
    return false;
  };

  const rpc = createUnixRpcClient({ socketPath, binaryPath, ensureRunning, report });
  const val = createValue<MirrorState>(INITIAL_MIRROR_STATE);
  let lastFrame: MirrorFrame | null = null;

  const setError = (err: unknown): void => {
    const message = err instanceof Error ? err.message : String(err);
    val.set((prev) => ({ ...prev, error: message }));
  };

  const syncStatus = async (): Promise<void> => {
    try {
      const raw = await rpc.call<Record<string, unknown>>('status', {});
      val.set((prev) => mapState(raw, prev));
    } catch (err) {
      val.set((prev) => ({
        ...prev,
        daemonOnline: false,
        error: err instanceof Error ? err.message : String(err),
      }));
    }
  };

  const unsub = rpc.subscribe((ev) => {
    if (ev.event === 'mirror.state' && typeof ev.state === 'object' && ev.state !== null) {
      val.set((prev) => mapState(ev.state as Record<string, unknown>, prev));
    } else if (ev.event === 'mirror.frame' && typeof ev.frame === 'object' && ev.frame !== null) {
      const f = ev.frame as Record<string, unknown>;
      lastFrame = {
        seq: Number(f.seq ?? 0),
        width: Number(f.width ?? 1179),
        height: Number(f.height ?? 2556),
        orientation: f.orientation === 'landscape' ? 'landscape' : 'portrait',
        ptsMs: Number(f.pts_ms ?? 0),
        fps: Number(f.fps ?? 60),
        codec: String(f.codec ?? 'h264'),
        hwAccel: String(f.hw_accel ?? 'auto'),
        format: String(f.format ?? 'h264-nal'),
        ...(typeof f.data_b64 === 'string' ? { dataB64: f.data_b64 } : {}),
      };
    }
  });

  void syncStatus();

  return {
    state: val.state,
    subscribe: val.subscribe,
    latestFrame: () => lastFrame,
    scanDevices: async () => {
      try {
        await rpc.call('devices.scan', {});
        await syncStatus();
      } catch (err) {
        setError(err);
      }
    },
    connect: async (deviceId, mode) => {
      try {
        const res = await rpc.call<Record<string, unknown>>('session.connect', {
          ...(deviceId ? { device_id: deviceId } : {}),
          ...(mode ? { mode } : {}),
        });
        val.set((prev) => mapState(res, prev));
      } catch (err) {
        setError(err);
      }
    },
    disconnect: async () => {
      try {
        const res = await rpc.call<Record<string, unknown>>('session.disconnect', {});
        lastFrame = null;
        val.set((prev) => mapState(res, prev));
      } catch (err) {
        setError(err);
      }
    },
    setTransport: async (mode: MirrorTransportMode) => {
      try {
        const res = await rpc.call<Record<string, unknown>>('transport.set', { mode });
        val.set((prev) => mapState(res, prev));
      } catch (err) {
        setError(err);
      }
    },
    setOrientation: async (orientation: MirrorOrientation) => {
      try {
        const res = await rpc.call<Record<string, unknown>>('orientation.set', { orientation });
        val.set((prev) => mapState(res, prev));
      } catch (err) {
        setError(err);
      }
    },
    setAudio: async (muted, volume) => {
      try {
        const res = await rpc.call<Record<string, unknown>>('audio.set', {
          ...(muted !== undefined ? { muted } : {}),
          ...(volume !== undefined ? { volume } : {}),
        });
        val.set((prev) => mapState(res, prev));
      } catch (err) {
        setError(err);
      }
    },
    sendInput: async (event: MirrorInputEvent) => {
      const payload: Record<string, unknown> =
        event.kind === 'pointer-down' ||
        event.kind === 'pointer-move' ||
        event.kind === 'pointer-up'
          ? { kind: event.kind, x: event.x, y: event.y, pointer_id: event.pointerId }
          : { ...event };
      await rpc.call('input.event', payload).catch(report);
    },
    bridgeClipboard: async (action, text) => {
      const res = await rpc
        .call<{ readonly text?: string }>('clipboard.bridge', {
          action,
          ...(text !== undefined ? { text } : {}),
        })
        .catch(() => ({ text: undefined }));
      return res.text;
    },
    dispose: () => {
      unsub();
    },
  };
}
