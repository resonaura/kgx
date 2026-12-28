/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile, spawn } from 'node:child_process';
import { readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { basename, join } from 'node:path';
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

const execFileAsync = promisify(execFile);

export interface V4l2ProcessHit {
  readonly pid: number;
  readonly comm: string;
  readonly device: string;
}

export interface MediaMonitorDeps {
  readonly pwDump?: () => Promise<string>;
  readonly pwDestroy?: (nodeId: number) => Promise<void>;
  readonly scanV4l2?: () => readonly V4l2ProcessHit[];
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

  return { sessions, cameraAvailable };
}

/**
 * Fallback `/dev/video*` procfs scanner: detects unsandboxed/legacy V4L2 processes
 * opening camera device nodes directly so the green indicator can never be bypassed.
 */
export function scanProcV4l2Openers(procRoot = '/proc'): readonly V4l2ProcessHit[] {
  const hits: V4l2ProcessHit[] = [];
  let pids: string[];
  try {
    pids = readdirSync(procRoot).filter((entry) => /^\d+$/.test(entry));
  } catch {
    return hits;
  }

  for (const pidStr of pids) {
    const pid = Number(pidStr);
    if (pid === process.pid) continue;
    const fdDir = join(procRoot, pidStr, 'fd');
    let fds: string[];
    try {
      fds = readdirSync(fdDir);
    } catch {
      continue;
    }
    const devices = new Set<string>();
    for (const fd of fds) {
      try {
        const target = readlinkSync(join(fdDir, fd));
        if (/^\/dev\/video\d+$/.test(target)) {
          devices.add(target);
        }
      } catch {
        // Race with closed fd or permission denied.
      }
    }
    if (devices.size === 0) continue;
    let comm = `pid-${pid}`;
    try {
      comm = readFileSync(join(procRoot, pidStr, 'comm'), 'utf8').trim() || comm;
    } catch {
      // Fallback to pid string.
    }
    // Skip PipeWire / WirePlumber daemons themselves (they hold `/dev/video*` on behalf of clients).
    if (/^(pipewire|wireplumber|yuzu-camfx)$/i.test(comm)) continue;
    for (const device of devices) {
      hits.push({ pid, comm, device });
    }
  }
  return hits;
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
  let debounce: ReturnType<typeof setTimeout> | null = null;
  child.on('error', () => undefined);
  child.stdout.on('data', () => {
    if (debounce !== null) clearTimeout(debounce);
    debounce = setTimeout(onChange, 120);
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
  const scanV4l2 = deps.scanV4l2 ?? (() => scanProcV4l2Openers());
  const watchPipeWire = deps.watchPipeWire ?? defaultWatchPipeWire;
  const resolveApp =
    deps.resolveApp ??
    (({ appId, binary, pid }) => {
      const client = appId || binary || (pid ? `pid:${pid}` : 'unknown');
      const name = appId ? appId.split('.').at(-1) || appId : binary ? basename(binary) : client;
      return { client, appName: name };
    });
  const recentWindowMs = deps.recentWindowMs ?? RECENT_ACTIVITY_WINDOW_MS;
  const pollV4l2Ms = deps.pollV4l2Ms ?? 1500;
  const report = deps.report ?? (() => undefined);

  const state = createValue<MediaPrivacyState>({
    active: [],
    recent: [],
    cameraAvailable: false,
  });

  const screenCastSessions = new Map<string, MediaPrivacySession>();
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
        deviceName: hit.device,
        startedAt: startedAtById.get(id) ?? now,
        source: 'v4l2',
      });
    }

    const nextActive: MediaPrivacySession[] = [
      ...pwSessions.map((s) => ({ ...s, startedAt: startedAtById.get(s.id) ?? s.startedAt })),
      ...v4l2Sessions,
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

    state.set(() => ({
      active: nextActive,
      recent: recentEntries,
      cameraAvailable: cameraAvailable || v4l2Hits.length > 0,
    }));
  };

  let latestPw: {
    readonly sessions: readonly MediaPrivacySession[];
    readonly cameraAvailable: boolean;
  } = {
    sessions: [],
    cameraAvailable: false,
  };

  const pollNow = async (): Promise<void> => {
    if (stopped) return;
    try {
      const dump = await pwDump();
      latestPw = parsePipeWireCaptureSessions(dump, resolveApp);
    } catch (error) {
      report(`MediaPrivacyMonitor pw-dump: ${String(error)}`);
    }
    const v4l2Hits = process.platform === 'linux' || deps.scanV4l2 ? scanV4l2() : [];
    mergeAndEmit(latestPw.sessions, v4l2Hits, latestPw.cameraAvailable);
  };

  const stopWatch = watchPipeWire(() => void pollNow());
  const pollTimer = setInterval(() => void pollNow(), pollV4l2Ms);
  void pollNow();

  const stopSession = (sessionId: string): void => {
    if (sessionId.startsWith('sc:')) {
      screenCastSessions.delete(sessionId);
      mergeAndEmit(latestPw.sessions, [], latestPw.cameraAvailable);
      return;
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
        id,
        kind: session.audioOnly ? 'system-audio' : 'screen',
        client: session.client,
        appName: session.appName,
        startedAt: Date.now(),
        source: 'screencast',
      });
      mergeAndEmit(latestPw.sessions, [], latestPw.cameraAvailable);
    },
    unregisterScreenCast: (id) => {
      screenCastSessions.delete(`sc:${id}`);
      mergeAndEmit(latestPw.sessions, [], latestPw.cameraAvailable);
    },
    pollNow,
    stop: () => {
      stopped = true;
      clearInterval(pollTimer);
      stopWatch();
    },
  };
}
