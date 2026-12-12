/* SPDX-License-Identifier: Apache-2.0. */
import {
  LaunchQueue,
  QuitListeners,
  type InstanceService,
  type LaunchService,
  type LifecycleService,
  type SecondLaunch,
} from '../port/lifecycle.js';
import { launchUrl, normalizeSchemes, parseLaunchArguments } from '../desktop/arguments.js';

interface PreventableEvent {
  preventDefault(): void;
}

/** The parts of Electron's `app` the lifecycle uses; pass `app` itself. */
export interface ElectronAppApi {
  readonly isPackaged: boolean;
  quit(): void;
  requestSingleInstanceLock(): boolean;
  on(event: 'before-quit', listener: (event: PreventableEvent) => void): unknown;
  on(
    event: 'second-instance',
    listener: (event: unknown, argv: string[], workingDirectory: string) => void,
  ): unknown;
  on(event: 'open-url', listener: (event: PreventableEvent, url: string) => void): unknown;
  on(event: 'open-file', listener: (event: PreventableEvent, path: string) => void): unknown;
}

export interface ElectronLaunchOptions {
  /** URL schemes the app handles (`['notes']` for `notes://…`), for deep links. */
  readonly schemes?: readonly string[];
  /** How long quitting waits for each before-quit listener; 5 seconds by default. */
  readonly quitTimeoutMs?: number;
  /** The process's arguments and directory; `process.argv` and `process.cwd()` by default. */
  readonly argv?: readonly string[];
  readonly cwd?: string;
}

/** The main process's lifecycle, instance and launch services, for `createElectronMainHost`. */
export interface ElectronLaunch {
  readonly lifecycle: LifecycleService;
  readonly instance: InstanceService;
  readonly launch: LaunchService;
}

/**
 * The user's arguments: without the executable and, unpackaged, without the app path. Electron
 * is run as `electron [flags] <app> [arguments]`, and a second instance's argv carries Chromium's
 * flags before the app path, so the app path is the first argument that is not a flag.
 */
export function userArguments(argv: readonly string[], packaged: boolean): string[] {
  const rest = argv.slice(1);
  if (packaged) return rest;
  const entry = rest.findIndex((argument) => !argument.startsWith('-'));
  return entry < 0 ? rest : [...rest.slice(0, entry), ...rest.slice(entry + 1)];
}

/**
 * Call at the top of the main process, before `app.whenReady()`: macOS delivers the URL or the
 * file the app was opened with before `ready`, and they would be lost without a listener.
 */
export function captureElectronLaunch(
  app: ElectronAppApi,
  options: ElectronLaunchOptions = {},
): ElectronLaunch {
  const schemes = normalizeSchemes(options.schemes ?? []);
  const queue = new LaunchQueue();
  const quitListeners = new QuitListeners(options.quitTimeoutMs ?? 5_000);
  const secondLaunches = new Set<(launch: SecondLaunch) => void>();
  let quitting: Promise<void> | undefined;
  let cleared = false;
  let lock: boolean | undefined;

  const open = (launch: SecondLaunch) => {
    for (const request of parseLaunchArguments(launch.argv, { schemes, cwd: launch.cwd }))
      queue.push(request);
  };
  const quit = (): Promise<void> => {
    quitting ??= quitListeners.run().then(() => {
      cleared = true;
      app.quit();
    });
    return quitting;
  };

  // Any quit (the menu, the OS, `app.quit()`) waits for the listeners once, then proceeds.
  app.on('before-quit', (event) => {
    if (cleared) return;
    event.preventDefault();
    void quit();
  });
  app.on('second-instance', (_event, argv, cwd) => {
    const launch = { argv: userArguments(argv, app.isPackaged), cwd };
    open(launch);
    for (const listener of secondLaunches) listener(launch);
  });
  app.on('open-url', (event, url) => {
    event.preventDefault();
    // macOS routes only the schemes the app registered; check them anyway.
    const request = schemes.length ? launchUrl(url, schemes) : undefined;
    if (request) queue.push(request);
  });
  app.on('open-file', (event, path) => {
    event.preventDefault();
    if (path) queue.push({ kind: 'file', path });
  });
  open({
    argv: userArguments(options.argv ?? process.argv, app.isPackaged),
    cwd: options.cwd ?? process.cwd(),
  });

  return {
    lifecycle: {
      support: { supported: true },
      quit,
      onBeforeQuit: (listener) => quitListeners.add(listener),
    },
    instance: {
      support: { supported: true },
      async requestLock() {
        lock ??= app.requestSingleInstanceLock();
        return lock;
      },
      onSecondLaunch(listener) {
        secondLaunches.add(listener);
        return () => {
          secondLaunches.delete(listener);
        };
      },
    },
    launch: { support: { supported: true }, onOpen: (listener) => queue.subscribe(listener) },
  };
}
