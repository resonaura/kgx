/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  AudioFxPort,
  CameraFxPort,
  MediaPrivacyPort,
  PrivacyCategoryId,
  PrivacyPort,
} from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import type { Compositor } from '@kgx/spaces';
import type { Program } from '@kgx/yuzu-registry';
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
  /** Whose screens other programs may be shown. */
  readonly compositor?: Compositor;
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
  const { env, compositor, sessionBus, modelsDir, programs, onOpenCategoryInSettings, report } =
    options;
  const stops: (() => void)[] = [];
  const nameOf = (id: string): string => programs().find((one) => one.id === id)?.name ?? id;

  const tccd = await openTccDaemon({
    userDbPath: defaultUserTccDbPath(env),
    ...(sessionBus ? { bus: sessionBus } : {}),
    wireplumber: { env, report },
    onOpenCategoryInSettings,
    report,
  });
  stops.push(tccd.stop);

  const monitor = openLinuxMediaPrivacyMonitor({
    resolveApp: ({ appId, binary, pid }) => {
      const owner = pid === undefined ? undefined : programOf(pid, programs());
      const client = owner || appId || binary || (pid ? `pid:${pid}` : 'unknown');
      return { client, appName: nameOf(client) };
    },
    report,
  });
  stops.push(monitor.stop);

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

  return {
    privacy: tccd.port,
    mediaPrivacy: monitor.port,
    audioFx: audioFx.port,
    cameraFx: cameraFx.port,
    stop: () => {
      for (const fn of stops.toReversed()) fn();
    },
  };
}
