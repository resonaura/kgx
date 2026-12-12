/* SPDX-License-Identifier: Apache-2.0. */
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { PlatformInfo } from '../platform.js';
import {
  LaunchQueue,
  QuitListeners,
  type InstanceService,
  type LaunchService,
  type LifecycleService,
  type SecondLaunch,
} from '../port/lifecycle.js';
import {
  unavailableInstance,
  unavailableLaunch,
  unavailableLifecycle,
} from '../port/unavailable.js';
import { parseLaunchArguments } from '../desktop/arguments.js';
import { SingleInstance, type TryAcquireLock } from './instance.js';

export interface NativeLifecycleOptions {
  readonly appId: string;
  /** URL schemes the app handles, for deep links passed as arguments. */
  readonly schemes: readonly string[];
  /** This launch's arguments after the runtime and entry script, and its directory. */
  readonly launch: SecondLaunch;
  /** The single-instance lock's directory; the app's per-user state directory by default. */
  readonly instanceDirectory?: string;
  readonly tryAcquire?: TryAcquireLock;
  /** macOS: run `onQuit` instead of letting AppKit end the process. From platform-desktop. */
  readonly installQuitHook?: (onQuit: () => void, title?: string) => boolean;
  readonly title?: string;
  readonly exit: (code: number) => void;
  readonly quitTimeoutMs: number;
}

export interface NativeLifecycle {
  readonly lifecycle: LifecycleService;
  readonly instance: InstanceService;
  readonly launch: LaunchService;
  /** Pass to the frame loop's `onTerminated`: the engine closed the last window. */
  terminated(): Promise<void>;
  dispose(): Promise<void>;
}

const NO_DESKTOP = "pass desktop: await import('@kgx/platform-desktop')";

/** Where an app keeps per-user state, by OS convention. */
export function appStateDirectory(appId: string, os: PlatformInfo['os']): string {
  const home = homedir();
  if (os === 'macos') return join(home, 'Library', 'Application Support', appId);
  if (os === 'windows') return join(process.env.APPDATA ?? join(home, 'AppData', 'Roaming'), appId);
  return join(process.env.XDG_STATE_HOME ?? join(home, '.local', 'state'), appId);
}

export function nativeLifecycle(
  platform: PlatformInfo,
  options: NativeLifecycleOptions,
): NativeLifecycle {
  const queue = new LaunchQueue();
  const listeners = new QuitListeners(options.quitTimeoutMs);
  const secondLaunches = new Set<(launch: SecondLaunch) => void>();
  let quitting: Promise<void> | undefined;
  let hooked = false;

  const quit = (): Promise<void> => {
    quitting ??= listeners.run().then(() => options.exit(0));
    return quitting;
  };

  // macOS ends the process itself on the quit command unless the app takes it over.
  const needsHook = platform.os === 'macos';
  const lifecycle: LifecycleService =
    needsHook && !options.installQuitHook
      ? unavailableLifecycle(
          platform,
          `${NO_DESKTOP} so macOS's quit command waits for before-quit listeners`,
        )
      : {
          support: { supported: true },
          quit,
          onBeforeQuit(listener) {
            if (needsHook && !hooked) {
              options.installQuitHook?.(() => void quit(), options.title);
              hooked = true;
            }
            return listeners.add(listener);
          },
        };

  const schemes = options.schemes;
  const open = (launch: SecondLaunch) => {
    for (const request of parseLaunchArguments(launch.argv, { schemes, cwd: launch.cwd }))
      queue.push(request);
  };
  // The engine does not hand macOS's open-URL and open-file events to JavaScript yet.
  const launch: LaunchService =
    platform.os === 'macos'
      ? unavailableLaunch(
          platform,
          'the KazumiGX engine does not deliver macOS open-URL and open-file events yet',
        )
      : { support: { supported: true }, onOpen: (listener) => queue.subscribe(listener) };
  if (launch.support.supported) open(options.launch);

  const single = options.tryAcquire
    ? new SingleInstance({
        directory: options.instanceDirectory ?? appStateDirectory(options.appId, platform.os),
        tryAcquire: options.tryAcquire,
        launch: options.launch,
        onSecondLaunch(second) {
          if (launch.support.supported) open(second);
          for (const listener of secondLaunches) listener(second);
        },
      })
    : undefined;
  const instance: InstanceService = single
    ? {
        support: { supported: true },
        requestLock: () => single.requestLock(),
        onSecondLaunch(listener) {
          secondLaunches.add(listener);
          return () => {
            secondLaunches.delete(listener);
          };
        },
      }
    : unavailableInstance(platform, `${NO_DESKTOP} for the single-instance lock`);

  return {
    lifecycle,
    instance,
    launch,
    terminated: quit,
    dispose: async () => {
      await single?.dispose();
    },
  };
}
