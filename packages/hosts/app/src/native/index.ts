/* SPDX-License-Identifier: Apache-2.0. */
import type { OpenSystemMenuBar } from '../linux/menubar.js';
import { nodeFileDialogs } from './files.js';
import type { TryAcquireLock } from './instance.js';
import { nativeLifecycle } from './lifecycle.js';
import { nativeShell, type NativeMenuRenderer } from './shell.js';
import type { SecondLaunch } from '../port/lifecycle.js';
import { currentPlatform, registerCapabilities, type PlatformInfo } from '../platform.js';
import {
  SERVICE_NAMES,
  type AppHost,
  type ClipboardService,
  type DialogService,
  type EdgeInsets,
  type NotificationResponse,
  type NotificationService,
  type SaveDialogOptions,
  type SecureStorageService,
  type WindowService,
} from '../port/services.js';
import {
  unavailableAppearance,
  unavailableClipboard,
  unavailableDialogs,
  unavailableNotifications,
  unavailableSecureStorage,
  unavailableWindow,
} from '../port/unavailable.js';

/**
 * The KazumiGX renderer methods this adapter uses, typed structurally so `@kgx/app` does not
 * depend on `@kgx/native`. A renderer without some of them (the engine's test renderer has no
 * window chrome or notifications) gets those services reported as unsupported.
 */
export interface NativeAppRenderer extends NativeMenuRenderer {
  setWindowTitle?(title: string): void;
  activateWindow?(): void;
  minimizeWindow?(): void;
  zoomWindow?(): void;
  toggleFullscreen?(): void;
  getWindowSize?(): { width: number; height: number };
  isWindowActive?(): boolean;
  isWindowFullscreen?(): boolean;
  isWindowMaximized?(): boolean;
  getWindowInsets?(): { effective: EdgeInsets };
  notify?(options: {
    tag: string;
    title: string;
    body?: string;
    actions?: Array<{ id: string; label: string }>;
  }): void;
  dismissNotification?(tag: string): void;
  onNotificationResponse?(callback: (response: NotificationResponse) => void): void;
  setAppIdentity?(identifier: string, name: string): void;
  /** macOS URL/file events, buffered since app initialization. Null detaches the callback. */
  onOpenUrls?(callback: ((urls: string[]) => void) | null): void;
  writeToClipboard?(text: string): void;
  readFromClipboard?(): string | null;
  promptForPaths?(options?: {
    files?: boolean;
    directories?: boolean;
    multiple?: boolean;
    prompt?: string;
  }): Promise<string[] | null>;
}

/** One secret in a store, as `@kgx/platform-desktop`'s keyring entries are shaped. */
export interface SecretEntry {
  getPassword(): Promise<string | null>;
  setPassword(password: string): Promise<void>;
  deleteCredential(): Promise<boolean>;
}

/**
 * What this adapter uses from `@kgx/platform-desktop`; pass the module itself:
 * `desktop: await import('@kgx/platform-desktop')`. Importing it in the app keeps it in
 * compiled executables, where a package cannot be looked up at run time.
 */
export interface DesktopServices {
  promptSaveFilePath(options: {
    title: string;
    defaultName: string;
    defaultDirectory?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
  }): Promise<string | null>;
  /** Needs `@napi-rs/keyring` installed; a call fails naming it when it is not. */
  createKeyringEntry(service: string, account: string): Promise<SecretEntry>;
  /** The single-instance lock: null when another process holds it. */
  tryAcquireProcessOwner?: TryAcquireLock;
  /** macOS: run `onQuit` instead of letting AppKit end the process; false elsewhere. */
  installQuitHook?(onQuit: () => void, title?: string): boolean;
  /** Linux: the application menu in global menu bars, over D-Bus. */
  openSystemMenuBar?: OpenSystemMenuBar;
}

export interface NativeAppOptions {
  readonly renderer: NativeAppRenderer;
  /** The app's reverse-DNS id from kgx.json: secrets are kept under it, notifications credited to it. */
  readonly appId: string;
  /** The app's display name, for notifications. Defaults to the id. */
  readonly appName?: string;
  /** The save panel and the OS keyring. Without it, `savePath` and `secrets` provide them. */
  readonly desktop?: DesktopServices;
  /** The secret store, instead of the OS keyring from `desktop`. */
  readonly secrets?: (service: string, account: string) => Promise<SecretEntry>;
  /** The save panel, instead of the one from `desktop`. */
  readonly savePath?: (options: SaveDialogOptions) => Promise<string | null>;
  /** Defaults to the running platform on the native engine. */
  readonly platform?: PlatformInfo;
  /** URL schemes the app handles (`['notes']` for `notes://…`), for deep links in arguments. */
  readonly schemes?: readonly string[];
  /** The window's title, so closing it on macOS also waits for before-quit listeners. */
  readonly title?: string;
  /** The single-instance lock's directory; the app's per-user state directory by default. */
  readonly instanceDirectory?: string;
  /** How long quitting waits for each before-quit listener; 5 seconds by default. */
  readonly quitTimeoutMs?: number;
  /** Ends the process after the before-quit listeners; `process.exit` by default. */
  readonly exit?: (code: number) => void;
  /** This launch's arguments and directory; `process.argv.slice(2)` and `process.cwd()`. */
  readonly launch?: SecondLaunch;
}

/** The native host, plus what the app's entry wires into the engine's frame loop. */
export interface NativeAppHost extends AppHost {
  /** Pass to the frame loop's `onTerminated`: runs before-quit listeners, then exits. */
  terminated(): Promise<void>;
  /** Releases the single-instance lock and its socket. */
  dispose(): Promise<void>;
}

type Method = keyof NativeAppRenderer;

/** The methods a service needs that this renderer lacks, or undefined when it has them all. */
function missing(renderer: NativeAppRenderer, methods: readonly Method[]): string | undefined {
  const absent = methods.filter((method) => typeof renderer[method] !== 'function');
  return absent.length ? `this renderer has no ${absent.join(', ')}` : undefined;
}

/** Calls a renderer method `missing()` has already confirmed. */
function call<M extends Method>(
  renderer: NativeAppRenderer,
  method: M,
): NonNullable<NativeAppRenderer[M]> {
  const fn = renderer[method];
  if (typeof fn !== 'function') throw new Error(`The renderer lost ${method}.`);
  // bind keeps the method's own type; TypeScript widens `renderer[method]` to every method's union.
  return fn.bind(renderer) as NonNullable<NativeAppRenderer[M]>;
}

const WINDOW: readonly Method[] = [
  'setWindowTitle',
  'activateWindow',
  'minimizeWindow',
  'zoomWindow',
  'toggleFullscreen',
  'getWindowSize',
  'isWindowActive',
  'isWindowFullscreen',
  'isWindowMaximized',
  'getWindowInsets',
];

function windowService(renderer: NativeAppRenderer, platform: PlatformInfo): WindowService {
  const reason = missing(renderer, WINDOW);
  if (reason) return unavailableWindow(platform, reason);
  const run = <M extends Method>(method: M) => call(renderer, method);
  return {
    support: { supported: true },
    setTitle: async (title) => run('setWindowTitle')(title),
    activate: async () => run('activateWindow')(),
    minimize: async () => run('minimizeWindow')(),
    zoom: async () => run('zoomWindow')(),
    toggleFullscreen: async () => run('toggleFullscreen')(),
    state: async () => ({
      ...run('getWindowSize')(),
      active: run('isWindowActive')(),
      fullscreen: run('isWindowFullscreen')(),
      maximized: run('isWindowMaximized')(),
      insets: run('getWindowInsets')().effective,
    }),
  };
}

function clipboardService(renderer: NativeAppRenderer, platform: PlatformInfo): ClipboardService {
  const reason = missing(renderer, ['writeToClipboard', 'readFromClipboard']);
  if (reason) return unavailableClipboard(platform, reason);
  return {
    support: { supported: true },
    readText: async () => call(renderer, 'readFromClipboard')(),
    writeText: async (text) => call(renderer, 'writeToClipboard')(text),
  };
}

function notificationService(
  renderer: NativeAppRenderer,
  platform: PlatformInfo,
  identity: { id: string; name: string },
): NotificationService {
  const reason = missing(renderer, ['notify', 'dismissNotification', 'onNotificationResponse']);
  if (reason) return unavailableNotifications(platform, reason);
  renderer.setAppIdentity?.(identity.id, identity.name);
  // The engine keeps one response handler; this service fans it out to every listener.
  const listeners = new Set<(response: NotificationResponse) => void>();
  let attached = false;
  return {
    support: { supported: true },
    notify: async ({ tag, title, body, actions }) =>
      call(
        renderer,
        'notify',
      )({
        tag,
        title,
        ...(body === undefined ? {} : { body }),
        ...(actions ? { actions: actions.map(({ id, label }) => ({ id, label })) } : {}),
      }),
    dismiss: async (tag) => call(renderer, 'dismissNotification')(tag),
    onResponse(listener) {
      if (!attached) {
        call(
          renderer,
          'onNotificationResponse',
        )((response) => {
          for (const each of listeners) each(response);
        });
        attached = true;
      }
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const NO_DESKTOP = "pass desktop: await import('@kgx/platform-desktop')";

function dialogService(
  renderer: NativeAppRenderer,
  platform: PlatformInfo,
  options: NativeAppOptions,
): DialogService {
  const rawSave = options.savePath ?? options.desktop?.promptSaveFilePath.bind(options.desktop);
  const save = rawSave
    ? (options: SaveDialogOptions) =>
        rawSave({
          title: options.title,
          defaultName: options.defaultName,
          ...(options.defaultDirectory ? { defaultDirectory: options.defaultDirectory } : {}),
          ...(options.filters
            ? {
                filters: options.filters.map((filter) => ({
                  name: filter.name,
                  extensions: [...filter.extensions],
                })),
              }
            : {}),
        })
    : undefined;
  const reason =
    missing(renderer, ['promptForPaths']) ??
    (save ? undefined : `${NO_DESKTOP} (or savePath) for the save panel`);
  const files = nodeFileDialogs(
    {
      open:
        typeof renderer.promptForPaths === 'function'
          ? (options) =>
              call(renderer, 'promptForPaths')({ ...options, files: true, directories: false })
          : undefined,
      save,
    },
    platform,
  );
  if (reason || !save) return { ...unavailableDialogs(platform, reason ?? 'no save panel'), files };
  return {
    files,
    support: { supported: true },
    async openPaths(options = { files: true }) {
      const paths = await call(renderer, 'promptForPaths')({ ...options });
      return paths?.length ? paths : null;
    },
    savePath: save,
  };
}

function secureStorageService(
  platform: PlatformInfo,
  appId: string,
  options: NativeAppOptions,
): SecureStorageService {
  const open = options.secrets ?? options.desktop?.createKeyringEntry.bind(options.desktop);
  if (!open) {
    return unavailableSecureStorage(platform, `${NO_DESKTOP} (or secrets) for the OS keyring`);
  }
  const entry = (account: string): Promise<SecretEntry> => open(appId, account);
  return {
    support: { supported: true },
    get: async (account) => (await entry(account)).getPassword(),
    set: async (account, secret) => (await entry(account)).setPassword(secret),
    delete: async (account) => (await entry(account)).deleteCredential(),
  };
}

/**
 * The host port on the KazumiGX engine (`@kgx/app/native`). Each service is built from the
 * renderer and, for the save panel and the OS keyring, `@kgx/platform-desktop`; what it
 * supports is registered with `platform.has()`.
 */
export function createNativeAppHost(options: NativeAppOptions): NativeAppHost {
  const platform = options.platform ?? currentPlatform();
  const { renderer, desktop } = options;
  const shell = nativeLifecycle(platform, {
    appId: options.appId,
    schemes: options.schemes ?? [],
    launch: options.launch ?? { argv: process.argv.slice(2), cwd: process.cwd() },
    instanceDirectory: options.instanceDirectory,
    tryAcquire: desktop?.tryAcquireProcessOwner?.bind(desktop),
    installQuitHook: desktop?.installQuitHook?.bind(desktop),
    onOpenUrls: renderer.onOpenUrls?.bind(renderer),
    title: options.title,
    exit: options.exit ?? ((code) => process.exit(code)),
    quitTimeoutMs: options.quitTimeoutMs ?? 5_000,
  });
  const shellServices = nativeShell(renderer, platform);
  const host: NativeAppHost = {
    platform,
    window: windowService(renderer, platform),
    clipboard: clipboardService(renderer, platform),
    notifications: notificationService(renderer, platform, {
      id: options.appId,
      name: options.appName ?? options.appId,
    }),
    dialogs: dialogService(renderer, platform, options),
    secureStorage: secureStorageService(platform, options.appId, options),
    appearance: unavailableAppearance(
      platform,
      'the KazumiGX engine does not report the system appearance yet',
    ),
    lifecycle: shell.lifecycle,
    instance: shell.instance,
    launch: shell.launch,
    applicationMenu: shellServices.applicationMenu,
    tray: shellServices.tray,
    power: shellServices.power,
    terminated: shell.terminated,
    dispose: shell.dispose,
  };
  registerCapabilities({
    ...Object.fromEntries(SERVICE_NAMES.map((name) => [name, host[name].support.supported])),
    'files.open': host.dialogs.files?.openSupport.supported ?? false,
    'files.save': host.dialogs.files?.saveSupport.supported ?? false,
  });
  return host;
}
