/* SPDX-License-Identifier: Apache-2.0. */
import { currentPlatform, registerCapabilities, type PlatformInfo } from '../platform.js';
import {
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
export interface NativeAppRenderer {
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

export interface NativeAppOptions {
  readonly renderer: NativeAppRenderer;
  /** The app's reverse-DNS id from kgx.json: secrets are kept under it, notifications credited to it. */
  readonly appId: string;
  /** The app's display name, for notifications. Defaults to the id. */
  readonly appName?: string;
  /** The secret store. Defaults to the OS keyring through `@kgx/platform-desktop`. */
  readonly secrets?: (service: string, account: string) => Promise<SecretEntry>;
  /** The save panel. Defaults to `@kgx/platform-desktop`'s. */
  readonly savePath?: (options: SaveDialogOptions) => Promise<string | null>;
  /** Defaults to the running platform on the native engine. */
  readonly platform?: PlatformInfo;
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

function dialogService(
  renderer: NativeAppRenderer,
  platform: PlatformInfo,
  savePath: NativeAppOptions['savePath'],
): DialogService {
  const reason =
    missing(renderer, ['promptForPaths']) ??
    (savePath || installed(DESKTOP) ? undefined : `install ${DESKTOP} for the save panel`);
  if (reason) return unavailableDialogs(platform, reason);
  return {
    support: { supported: true },
    async openPaths(options = { files: true }) {
      const paths = await call(renderer, 'promptForPaths')({ ...options });
      return paths?.length ? paths : null;
    },
    async savePath(options) {
      if (savePath) return savePath(options);
      const { promptSaveFilePath } = await import('@kgx/platform-desktop');
      return promptSaveFilePath({
        title: options.title,
        defaultName: options.defaultName,
        ...(options.defaultDirectory ? { defaultDirectory: options.defaultDirectory } : {}),
        ...(options.filters
          ? {
              filters: options.filters.map((f) => ({
                name: f.name,
                extensions: [...f.extensions],
              })),
            }
          : {}),
      });
    },
  };
}

/** Whether an optional peer is installed; services that need a missing one say so. */
function installed(name: string): boolean {
  try {
    import.meta.resolve(name);
    return true;
  } catch {
    // Not installed: the caller reports the service as unsupported, naming the package.
    return false;
  }
}

const DESKTOP = '@kgx/platform-desktop';

function secureStorageService(
  platform: PlatformInfo,
  appId: string,
  secrets: NativeAppOptions['secrets'],
): SecureStorageService {
  const absent = secrets ? [] : [DESKTOP, '@napi-rs/keyring'].filter((name) => !installed(name));
  if (absent.length) {
    return unavailableSecureStorage(
      platform,
      `install ${absent.join(' and ')} to use the OS keyring`,
    );
  }
  const entry = async (account: string): Promise<SecretEntry> => {
    if (secrets) return secrets(appId, account);
    const { createKeyringEntry } = await import('@kgx/platform-desktop');
    return createKeyringEntry(appId, account);
  };
  return {
    support: { supported: true },
    get: async (account) => (await entry(account)).getPassword(),
    set: async (account, secret) => (await entry(account)).setPassword(secret),
    delete: async (account) => (await entry(account)).deleteCredential(),
  };
}

/**
 * The host port on the KazumiGX engine (`@kgx/app/native`). Each service is built from the
 * renderer and `@kgx/platform-desktop`, and registered with `platform.has()`.
 */
export function createNativeAppHost(options: NativeAppOptions): AppHost {
  const platform = options.platform ?? currentPlatform();
  const { renderer } = options;
  const host: AppHost = {
    platform,
    window: windowService(renderer, platform),
    clipboard: clipboardService(renderer, platform),
    notifications: notificationService(renderer, platform, {
      id: options.appId,
      name: options.appName ?? options.appId,
    }),
    dialogs: dialogService(renderer, platform, options.savePath),
    secureStorage: secureStorageService(platform, options.appId, options.secrets),
    appearance: unavailableAppearance(
      platform,
      'the KazumiGX engine does not report the system appearance yet',
    ),
  };
  registerCapabilities({
    window: host.window.support.supported,
    clipboard: host.clipboard.support.supported,
    notifications: host.notifications.support.supported,
    dialogs: host.dialogs.support.supported,
    secureStorage: host.secureStorage.support.supported,
    appearance: host.appearance.support.supported,
  });
  return host;
}
