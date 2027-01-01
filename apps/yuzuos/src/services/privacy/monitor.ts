/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile, spawn } from 'node:child_process';
import { basename } from 'node:path';
import { promisify } from 'node:util';
import {
  createValue,
  RECENT_ACTIVITY_WINDOW_MS,
  type MediaPrivacyPort,
  type MediaPrivacyRecentEntry,
  type MediaPrivacySession,
  type MediaPrivacyState,
  type MediaStreamKind,
} from '@kgx/desktop';
import {
  CameraHolders,
  createPwMonRelevanceFilter,
  scanProcV4l2Openers,
  scanProcV4l2OpenersAsync,
  type V4l2ProcessHit,
} from './probes.js';

export { createPwMonRelevanceFilter, scanProcV4l2Openers, scanProcV4l2OpenersAsync };
export type { V4l2ProcessHit };

const execFileAsync = promisify(execFile);

export interface MediaMonitorDeps {
  readonly pwDump?: () => Promise<string>;
  readonly pwDestroy?: (nodeId: number) => Promise<void>;
  readonly scanV4l2?: () => readonly V4l2ProcessHit[];
  readonly scanV4l2Async?: () => Promise<readonly V4l2ProcessHit[]>;
  readonly watchPipeWire?: (onChange: () => void) => () => void;
  readonly resolveApp?: (hint: {
    readonly pid?: number;
    readonly appId?: string;
    readonly binary?: string;
  }) => { readonly client: string; readonly appName: string };
  readonly pollV4l2Ms?: number;
  readonly recentWindowMs?: number;
  readonly report?: (message: string) => void;
}

export interface LinuxMediaPrivacyMonitor {
  readonly port: MediaPrivacyPort;
  readonly registerScreenCast: (session: {
    readonly id: string;
    readonly client: string;
    readonly appName: string;
    readonly audioOnly?: boolean;
  }) => void;
  readonly unregisterScreenCast: (id: string) => void;
  readonly registerAppActivity: (session: {
    readonly id: string;
    readonly kind: MediaStreamKind;
    readonly client: string;
    readonly appName: string;
    readonly deviceName?: string;
  }) => void;
  readonly unregisterAppActivity: (id: string) => void;
  readonly unregisterClientActivity: (client: string, kind: MediaStreamKind) => void;
  readonly pollNow: () => Promise<void>;
  readonly stop: () => void;
}

/** Parses `pw-dump` JSON output into active Camera / Microphone / ScreenCast capture streams. */
export function parsePipeWireCaptureSessions(
  dumpJson: string,
  resolveApp: NonNullable<MediaMonitorDeps['resolveApp']>,
  now = Date.now(),
): { readonly sessions: readonly MediaPrivacySession[]; readonly cameraAvailable: boolean } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(dumpJson);
  } catch {
    return { sessions: [], cameraAvailable: false };
  }
  if (!Array.isArray(parsed)) return { sessions: [], cameraAvailable: false };

  let cameraAvailable = false;
  // The stream knows only itself; what it looks through is the camera that runs.
  let camera: string | undefined;
  const sessions: MediaPrivacySession[] = [];

  for (const item of parsed) {
    if (typeof item !== 'object' || item === null) continue;
    const obj = item as Record<string, unknown>;
    if (obj.type !== 'PipeWire:Interface:Node') continue;
    const id = typeof obj.id === 'number' ? obj.id : -1;
    const info =
      typeof obj.info === 'object' && obj.info !== null
        ? (obj.info as Record<string, unknown>)
        : {};
    const props =
      typeof info.props === 'object' && info.props !== null
        ? (info.props as Record<string, unknown>)
        : {};
    const nodeState = typeof info.state === 'string' ? info.state : '';
    const mediaClass = String(props['media.class'] ?? '');

    if (mediaClass === 'Video/Source') {
      cameraAvailable = true;
      if (nodeState === 'running' && typeof props['node.description'] === 'string')
        camera = props['node.description'].replace(/ \((?:V4L2|libcamera)\)$/i, '');
      continue;
    }
    if (nodeState !== 'running') continue;

    // Ignore our own internal virtual camera/audio processing helper nodes.
    const nodeName = String(props['node.name'] ?? '');
    if (nodeName.startsWith('yuzu_managed_') || nodeName.startsWith('yuzu_virtual_')) continue;

    let kind: MediaStreamKind | null = null;
    const mediaRole = String(props['media.role'] ?? '').toLowerCase();
    if (mediaClass === 'Stream/Input/Video') {
      kind = mediaRole === 'screen' || mediaRole === 'capture' ? 'screen' : 'camera';
    } else if (mediaClass === 'Stream/Input/Audio') {
      kind =
        props['stream.capture.sink'] === true || mediaRole === 'loopback'
          ? 'system-audio'
          : 'microphone';
    }
    if (!kind) continue;

    const pidRaw = props['application.process.id'];
    const pid = typeof pidRaw === 'number' ? pidRaw : Number(pidRaw) || undefined;
    const appId =
      typeof props['pipewire.access.portal.app_id'] === 'string'
        ? props['pipewire.access.portal.app_id']
        : typeof props['application.id'] === 'string'
          ? props['application.id']
          : typeof props['application.name'] === 'string'
            ? props['application.name']
            : undefined;
    const binary =
      typeof props['application.process.binary'] === 'string'
        ? props['application.process.binary']
        : undefined;
    const resolved = resolveApp({ pid, appId, binary });

    sessions.push({
      id: `pw:${id}`,
      kind,
      client: resolved.client,
      appName: resolved.appName,
      ...(pid !== undefined ? { pid } : {}),
      deviceName:
        typeof props['node.description'] === 'string'
          ? props['node.description']
          : typeof props['media.name'] === 'string'
            ? props['media.name']
            : undefined,
      startedAt: now,
      source: 'pipewire',
    });
  }

  const named = sessions.map((one) =>
    one.kind === 'camera' && camera ? { ...one, deviceName: camera } : one,
  );
  return { sessions: named, cameraAvailable };
}

const defaultPwDump = async (): Promise<string> =>
  (await execFileAsync('pw-dump', [], { env: { ...process.env, LC_ALL: 'C' } })).stdout;

const defaultPwDestroy = async (nodeId: number): Promise<void> => {
  await execFileAsync('pw-cli', ['destroy', String(nodeId)], {
    env: { ...process.env, LC_ALL: 'C' },
  });
};

function defaultWatchPipeWire(onChange: () => void): () => void {
  const child = spawn('pw-mon', ['--no-colors'], {
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, LC_ALL: 'C' },
  });
  const isRelevant = createPwMonRelevanceFilter();
  let debounce: ReturnType<typeof setTimeout> | null = null;
  child.on('error', () => undefined);
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    if (!isRelevant(chunk)) return;
    if (debounce !== null) clearTimeout(debounce);
    debounce = setTimeout(() => {
      debounce = null;
      onChange();
    }, 150);
  });
  return () => {
    if (debounce !== null) clearTimeout(debounce);
    child.kill();
  };
}

/**
 * Real-time Linux `MediaPrivacyMonitor` combining:
 * 1. PipeWire/WirePlumber graph stream telemetry (`pw-dump` + `pw-mon`)
 * 2. Fallback `/dev/video*` V4L2 procfs opener scanning
 * 3. Compositor / `xdg-desktop-portal-yuzu` ScreenCast session hooks
 * 4. 60-second Recent Activity Buffer
 */
export function openLinuxMediaPrivacyMonitor(
  deps: MediaMonitorDeps = {},
): LinuxMediaPrivacyMonitor {
  const pwDump = deps.pwDump ?? defaultPwDump;
  const pwDestroy = deps.pwDestroy ?? defaultPwDestroy;
  const scanV4l2Sync = deps.scanV4l2;
  const holders = new CameraHolders();
  const scanV4l2Async =
    deps.scanV4l2Async ?? (scanV4l2Sync ? async () => scanV4l2Sync() : () => holders.look());
  const watchPipeWire = deps.watchPipeWire ?? defaultWatchPipeWire;
  const resolveApp =
    deps.resolveApp ??
    (({ appId, binary, pid }) => {
      const client = appId || binary || (pid ? `pid:${pid}` : 'unknown');
      const name = appId ? appId.split('.').at(-1) || appId : binary ? basename(binary) : client;
      return { client, appName: name };
    });
  const recentWindowMs = deps.recentWindowMs ?? RECENT_ACTIVITY_WINDOW_MS;
  const pollV4l2Ms = deps.pollV4l2Ms ?? 2500;
  const report = deps.report ?? (() => undefined);

  const state = createValue<MediaPrivacyState>({
    active: [],
    recent: [],
    cameraAvailable: false,
  });

  const screenCastSessions = new Map<string, MediaPrivacySession>();
  const appActivitySessions = new Map<string, MediaPrivacySession>();
  const startedAtById = new Map<string, number>();
  let recentEntries: MediaPrivacyRecentEntry[] = [];
  let stopped = false;

  const mergeAndEmit = (
    pwSessions: readonly MediaPrivacySession[],
    v4l2Hits: readonly V4l2ProcessHit[],
    cameraAvailable: boolean,
  ): void => {
    const now = Date.now();
    const prevActive = state.state().active;

    const v4l2Sessions: MediaPrivacySession[] = [];
    const pwCameraPids = new Set(
      pwSessions.filter((s) => s.kind === 'camera' && s.pid !== undefined).map((s) => s.pid!),
    );
    for (const hit of v4l2Hits) {
      if (pwCameraPids.has(hit.pid)) continue;
      const resolved = resolveApp({ pid: hit.pid, binary: hit.comm });
      const id = `v4l2:${hit.pid}:${hit.device}`;
      v4l2Sessions.push({
        id,
        kind: 'camera',
        client: resolved.client,
        appName: resolved.appName,
        pid: hit.pid,
        deviceName: hit.name ?? hit.device,
        startedAt: startedAtById.get(id) ?? now,
        source: 'v4l2',
      });
    }

    const seenClientKind = new Set<string>();
    for (const s of pwSessions) seenClientKind.add(`${s.client}\0${s.kind}`);
    for (const s of v4l2Sessions) seenClientKind.add(`${s.client}\0${s.kind}`);
    const extraAppSessions = [...appActivitySessions.values()].filter(
      (s) => !seenClientKind.has(`${s.client}\0${s.kind}`),
    );

    const nextActive: MediaPrivacySession[] = [
      ...pwSessions.map((s) => ({ ...s, startedAt: startedAtById.get(s.id) ?? s.startedAt })),
      ...v4l2Sessions,
      ...extraAppSessions,
      ...screenCastSessions.values(),
    ];

    for (const s of nextActive) {
      if (!startedAtById.has(s.id)) startedAtById.set(s.id, s.startedAt);
    }

    const nextIds = new Set(nextActive.map((s) => s.id));
    for (const old of prevActive) {
      if (!nextIds.has(old.id)) {
        startedAtById.delete(old.id);
        recentEntries = [
          {
            id: `${old.id}-recent-${now}`,
            kind: old.kind,
            client: old.client,
            appName: old.appName,
            endedAt: now,
          },
          ...recentEntries.filter((r) => !(r.client === old.client && r.kind === old.kind)),
        ].slice(0, 12);
      }
    }

    const cutoff = now - recentWindowMs;
    recentEntries = recentEntries.filter((r) => r.endedAt > cutoff);

    const nextCameraAvailable = cameraAvailable || v4l2Hits.length > 0;
    const prev = state.state();
    const sameActive =
      prev.active.length === nextActive.length &&
      prev.active.every((a, i) => {
        const b = nextActive[i]!;
        return (
          a.id === b.id &&
          a.kind === b.kind &&
          a.client === b.client &&
          a.appName === b.appName &&
          a.deviceName === b.deviceName
        );
      });
    const sameRecent =
      prev.recent.length === recentEntries.length &&
      prev.recent.every((a, i) => a.id === recentEntries[i]!.id);
    if (sameActive && sameRecent && prev.cameraAvailable === nextCameraAvailable) {
      return;
    }

    state.set(() => ({
      active: nextActive,
      recent: recentEntries,
      cameraAvailable: nextCameraAvailable,
    }));
  };

  let latestPw: {
    readonly sessions: readonly MediaPrivacySession[];
    readonly cameraAvailable: boolean;
  } = {
    sessions: [],
    cameraAvailable: false,
  };
  let latestV4l2: readonly V4l2ProcessHit[] = [];
  let v4l2Scanning = false;
  let pwPolling: Promise<void> | null = null;
  let pwPending = false;
  let pwCooldownTimer: ReturnType<typeof setTimeout> | null = null;
  let lastPwPollAt = 0;

  const pollV4l2Only = async (): Promise<void> => {
    if (stopped || v4l2Scanning) return;
    if (process.platform !== 'linux' && !deps.scanV4l2 && !deps.scanV4l2Async) {
      mergeAndEmit(latestPw.sessions, [], latestPw.cameraAvailable);
      return;
    }
    v4l2Scanning = true;
    try {
      latestV4l2 = await scanV4l2Async();
    } catch {
      // Ignore transient procfs races.
    } finally {
      v4l2Scanning = false;
    }
    if (!stopped) mergeAndEmit(latestPw.sessions, latestV4l2, latestPw.cameraAvailable);
  };

  const runPwPoll = async (includeV4l2: boolean): Promise<void> => {
    if (stopped) return;
    lastPwPollAt = Date.now();
    try {
      const dump = await pwDump();
      latestPw = parsePipeWireCaptureSessions(dump, resolveApp);
    } catch (error) {
      report(`MediaPrivacyMonitor pw-dump: ${String(error)}`);
    }
    if (stopped) return;
    if (includeV4l2) {
      await pollV4l2Only();
    } else {
      mergeAndEmit(latestPw.sessions, latestV4l2, latestPw.cameraAvailable);
    }
  };

  const schedulePwPoll = (): void => {
    if (stopped) return;
    if (pwPolling !== null) {
      pwPending = true;
      return;
    }
    const elapsed = Date.now() - lastPwPollAt;
    if (elapsed < 250) {
      if (pwCooldownTimer === null) {
        pwCooldownTimer = setTimeout(() => {
          pwCooldownTimer = null;
          schedulePwPoll();
        }, 250 - elapsed);
      }
      return;
    }
    void poll(false);
  };

  const poll = (includeV4l2: boolean): Promise<void> => {
    const job = runPwPoll(includeV4l2).finally(() => {
      pwPolling = null;
      if (pwPending && !stopped) {
        pwPending = false;
        schedulePwPoll();
      }
    });
    pwPolling = job;
    return job;
  };

  const pollNow = async (): Promise<void> => {
    while (pwPolling && !stopped) await pwPolling;
    if (!stopped) await poll(true);
  };

  const stopWatch = watchPipeWire(schedulePwPoll);
  let pollTicks = 0;
  const pollTimer = setInterval(() => {
    pollTicks += 1;
    // Periodic safety sweep of PipeWire every 2 ticks (~5s) catches any missed `pw-mon` transition.
    if (pollTicks % 2 === 0) schedulePwPoll();
    void pollV4l2Only();
  }, pollV4l2Ms);
  void pollNow();

  const emitLatest = (): void => mergeAndEmit(latestPw.sessions, latestV4l2, latestPw.cameraAvailable);
  const stopSession = (sessionId: string): void => {
    if (sessionId.startsWith('sc:')) {
      screenCastSessions.delete(sessionId);
      return emitLatest();
    }
    if (sessionId.startsWith('app:')) {
      appActivitySessions.delete(sessionId);
      return emitLatest();
    }
    if (sessionId.startsWith('pw:')) {
      const nodeId = Number(sessionId.slice(3));
      if (Number.isFinite(nodeId)) {
        void pwDestroy(nodeId)
          .then(() => pollNow())
          .catch((error) => report(`MediaPrivacyMonitor stopSession: ${String(error)}`));
      }
    }
  };

  return {
    port: {
      state: state.state,
      subscribe: state.subscribe,
      stopSession,
      clearRecent: () => {
        recentEntries = [];
        state.set((prev) => ({ ...prev, recent: [] }));
      },
    },
    registerScreenCast: (session) => {
      const id = `sc:${session.id}`;
      screenCastSessions.set(id, {
        id, kind: session.audioOnly ? 'system-audio' : 'screen',
        client: session.client, appName: session.appName, startedAt: Date.now(), source: 'screencast',
      });
      emitLatest();
    },
    unregisterScreenCast: (id) => { screenCastSessions.delete(`sc:${id}`); emitLatest(); },
    registerAppActivity: (session) => {
      const id = `app:${session.id}`;
      appActivitySessions.set(id, {
        id, kind: session.kind, client: session.client, appName: session.appName,
        ...(session.deviceName ? { deviceName: session.deviceName } : {}),
        startedAt: startedAtById.get(id) ?? Date.now(), source: 'pipewire',
      });
      emitLatest();
    },
    unregisterAppActivity: (id) => { appActivitySessions.delete(`app:${id}`); emitLatest(); },
    unregisterClientActivity: (client, kind) => {
      for (const [key, entry] of appActivitySessions) {
        if (entry.client === client && entry.kind === kind) appActivitySessions.delete(key);
      }
      emitLatest();
    },
    pollNow,
    stop: () => {
      stopped = true;
      clearInterval(pollTimer);
      if (pwCooldownTimer !== null) clearTimeout(pwCooldownTimer);
      stopWatch();
    },
  };
}
