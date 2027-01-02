/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  AudioFxPort,
  CameraFxPort,
  MediaPrivacyPort,
  MediaStreamKind,
  PrivacyCategoryId,
  PrivacyPort,
  TccService,
} from '@kgx/desktop';
import { isTccService } from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import type { Compositor } from '@kgx/spaces';
import type { IpcService } from '@kgx/yuzu-host';
import type { Program } from '@kgx/yuzu-registry';
import { createUnixRpcClient, yuzuRuntimeSocket, type UnixRpcClient } from '../continuity/ipc.js';
import { openLinuxAudioFx } from '../audiofx/index.js';
import { openLinuxCameraFx } from '../camfx/index.js';
import { openLinuxMediaPrivacyMonitor } from './monitor.js';
import { programOf } from './owner.js';
import { openPrivacyPortal } from './portal.js';
import { ScreenShares } from './shares.js';
import { defaultUserTccDbPath } from './tcc-db.js';
import { openTccDaemon } from './tccd.js';

export interface LinuxPrivacyStackOptions {
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Optional native Rust `yuzu-tccd` JSON-RPC client (`tccd.sock`). */
  readonly tccdRpc?: UnixRpcClient;
  /** Whose screens other programs may be shown. */
  readonly compositor?: Compositor;
  readonly ipc?: IpcService;
  readonly sessionBus?: DBusConnection | null;
  readonly modelsDir: string;
  /** The programs that are installed, and where. */
  readonly programs: () => readonly Pick<Program, 'id' | 'name' | 'path'>[];
  readonly onOpenCategoryInSettings?: (category: PrivacyCategoryId, client?: string) => void;
  readonly report: (message: string) => void;
}

export interface LinuxPrivacyStack {
  readonly privacy: PrivacyPort;
  readonly mediaPrivacy: MediaPrivacyPort;
  readonly audioFx: AudioFxPort;
  readonly cameraFx: CameraFxPort;
  readonly setRecording: (active: boolean, withMic: boolean) => void;
  readonly stop: () => void;
}

/**
 * Boots the complete Linux YuzuOS privacy & media-effects subsystem:
 * `yuzu-tccd` (SQLite + D-Bus + WirePlumber), `xdg-desktop-portal-yuzu`,
 * `MediaPrivacyMonitor`, `yuzu-audiofx`, and `yuzu-camfx`.
 */
export async function openLinuxPrivacyStack(
  options: LinuxPrivacyStackOptions,
): Promise<LinuxPrivacyStack> {
  const {
    env,
    tccdRpc,
    compositor,
    ipc,
    sessionBus,
    modelsDir,
    programs,
    onOpenCategoryInSettings,
    report,
  } = options;
  const stops: (() => void)[] = [];
  const nameOf = (id: string): string => programs().find((one) => one.id === id)?.name ?? id;

  const monitor = openLinuxMediaPrivacyMonitor({
    resolveApp: ({ appId, binary, pid }) => {
      const owner = pid === undefined ? undefined : programOf(pid, programs());
      const client = owner || appId || binary || (pid ? `pid:${pid}` : 'unknown');
      return { client, appName: nameOf(client) };
    },
    report,
  });
  stops.push(monitor.stop);

  const daemonRpc =
    tccdRpc ??
    (process.platform === 'linux'
      ? createUnixRpcClient({
          socketPath: yuzuRuntimeSocket(
            'tccd.sock',
            'YUZU_TCCD_SOCKET',
            env as NodeJS.ProcessEnv,
          ),
          report,
        })
      : undefined);

  const tccd = await openTccDaemon({
    userDbPath: defaultUserTccDbPath(env),
    ...(daemonRpc ? { daemonRpc } : {}),
    ...(sessionBus ? { bus: sessionBus } : {}),
    wireplumber: { env, report },
    onRevoke: (service, client) => {
      if (service === 'microphone') monitor.unregisterClientActivity(client, 'microphone');
      if (service === 'camera') monitor.unregisterClientActivity(client, 'camera');
      if (service === 'screen-recording') monitor.unregisterClientActivity(client, 'screen');
    },
    onOpenCategoryInSettings,
    report,
  });
  stops.push(tccd.stop);

  // Enforce TCC uniformly across ALL camera & microphone streams (bundled system apps AND third-party apps).
  const prompting = new Set<string>();
  const enforceActiveStreams = (): void => {
    for (const session of monitor.port.state().active) {
      if (session.kind !== 'microphone' && session.kind !== 'camera') continue;
      if (!session.client || session.client === 'unknown') continue;
      const service: TccService = session.kind;
      const auth = tccd.port.check(service, session.client);
      if (auth === 'denied') {
        monitor.port.stopSession(session.id);
        void tccd.wireplumber.revokeActiveStreams(session.client, service).catch(() => undefined);
      } else if (auth === 'unknown') {
        const key = `${service}\0${session.client}`;
        if (prompting.has(key)) continue;
        prompting.add(key);
        void tccd.port
          .request({
            service,
            client: session.client,
            clientType: session.client.includes('.') ? 'bundle_id' : 'executable_path',
            appName: session.appName || nameOf(session.client),
          })
          .then((outcome) => {
            if (outcome.authValue === 'denied') {
              monitor.port.stopSession(session.id);
              void tccd.wireplumber.revokeActiveStreams(session.client, service).catch(() => undefined);
            }
          })
          .finally(() => prompting.delete(key));
      }
    }
  };
  stops.push(monitor.port.subscribe(enforceActiveStreams));
  enforceActiveStreams();

  if (ipc) {
    stops.push(
      ipc.on('privacy:activity', ({ from, data }) => {
        if (typeof data !== 'object' || data === null) return;
        const kindRaw = Reflect.get(data, 'kind');
        const active = Reflect.get(data, 'active') === true;
        if (
          kindRaw !== 'microphone' &&
          kindRaw !== 'camera' &&
          kindRaw !== 'screen' &&
          kindRaw !== 'system-audio'
        ) {
          return;
        }
        const kind: MediaStreamKind = kindRaw;
        const appId = typeof Reflect.get(data, 'appId') === 'string' ? String(Reflect.get(data, 'appId')) : from;
        const appName =
          typeof Reflect.get(data, 'appName') === 'string'
            ? String(Reflect.get(data, 'appName'))
            : nameOf(appId);
        const id =
          typeof Reflect.get(data, 'id') === 'string'
            ? String(Reflect.get(data, 'id'))
            : `${appId}:${kind}`;
        const deviceName =
          typeof Reflect.get(data, 'deviceName') === 'string'
            ? String(Reflect.get(data, 'deviceName'))
            : undefined;
        if (active) {
          monitor.registerAppActivity({ id, kind, client: appId, appName, ...(deviceName ? { deviceName } : {}) });
        } else {
          monitor.unregisterAppActivity(id);
        }
      }),
      ipc.on('privacy:request', ({ from, data }) => {
        if (typeof data !== 'object' || data === null) return;
        const rawSvc = Reflect.get(data, 'service');
        const replyTopic = Reflect.get(data, 'replyTopic');
        if (typeof rawSvc !== 'string' || !isTccService(rawSvc) || typeof replyTopic !== 'string') return;
        const client = typeof Reflect.get(data, 'client') === 'string' ? String(Reflect.get(data, 'client')) : from;
        const appName =
          typeof Reflect.get(data, 'appName') === 'string'
            ? String(Reflect.get(data, 'appName'))
            : nameOf(client);
        void tccd.port
          .request({ service: rawSvc, client, clientType: 'bundle_id', appName })
          .then((outcome) => ipc.send(from, replyTopic, { authValue: outcome.authValue }))
          .catch(() => ipc.send(from, replyTopic, { authValue: 'denied' }).catch(() => undefined));
      }),
    );
  }

  if (sessionBus) {
    const shares = compositor && new ScreenShares(compositor, report);
    if (shares) stops.push(shares.stop);
    try {
      const stopPortal = await openPrivacyPortal({
        bus: sessionBus,
        privacy: tccd.port,
        resolveAppName: nameOf,
        onScreenCastStart: (session) => {
          monitor.registerScreenCast({
            id: session.handle,
            client: session.appId,
            appName: nameOf(session.appId),
          });
          return shares?.open(session) ?? null;
        },
        onScreenCastStop: (handle) => {
          shares?.close(handle);
          monitor.unregisterScreenCast(handle);
        },
        isOwnShare: (process) => shares?.isOwn(process) ?? false,
        report,
      });
      stops.push(stopPortal);
    } catch (error) {
      report(`xdg-desktop-portal-yuzu: ${String(error)}`);
    }
  }

  const audioFx = await openLinuxAudioFx({
    env,
    mediaPrivacy: monitor.port,
    report,
  });
  stops.push(audioFx.stop);

  const cameraFx = openLinuxCameraFx({
    env,
    mediaPrivacy: monitor.port,
    modelsDir,
    report,
  });
  stops.push(cameraFx.stop);

  const setRecording = (active: boolean, withMic: boolean): void => {
    if (active) {
      monitor.registerScreenCast({ id: 'yuzuos-capture', client: 'com.kazumigx.yuzuos.screenshot', appName: 'Screenshot' });
      if (withMic) {
        monitor.registerAppActivity({
          id: 'yuzuos-capture:mic', kind: 'microphone',
          client: 'com.kazumigx.yuzuos.screenshot', appName: 'Screenshot',
        });
      }
    } else {
      monitor.unregisterScreenCast('yuzuos-capture');
      monitor.unregisterAppActivity('yuzuos-capture:mic');
    }
  };

  return {
    privacy: tccd.port,
    mediaPrivacy: monitor.port,
    audioFx: audioFx.port,
    cameraFx: cameraFx.port,
    setRecording,
    stop: () => {
      for (const fn of stops.toReversed()) fn();
    },
  };
}
