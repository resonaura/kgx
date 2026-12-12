/* SPDX-License-Identifier: Apache-2.0. */
import { release } from 'node:os';
import type { BrowserWindow, Clipboard, Dialog } from 'electron';
import { registerCapabilities, type PlatformInfo } from '../platform.js';
import { operatingSystemOf } from '../target.js';
import { SERVICE_NAMES, type AppHost, type ColorScheme } from '../port/services.js';
import {
  unavailableInstance,
  unavailableLaunch,
  unavailableLifecycle,
  unavailableSecureStorage,
} from '../port/unavailable.js';
import type { ElectronLaunch } from './lifecycle.js';
import { electronShell, type ElectronShellApis } from './shell.js';
import type { DesktopServices, SecretEntry } from '../native/index.js';
import { electronNotifications, type NotificationApi } from './notifications.js';
import { electronDialogs } from './dialogs.js';

export { bindElectronAppHost, describeAppHost, type AppIpcRouter } from './binding.js';
export { electronAppChannels, type ElectronAppChannels } from './protocol.js';
export type { ElectronShellApis } from './shell.js';
export {
  captureElectronLaunch,
  type ElectronAppApi,
  type ElectronLaunch,
  type ElectronLaunchOptions,
} from './lifecycle.js';

export interface ElectronMainApis extends ElectronShellApis {
  readonly clipboard: Pick<Clipboard, 'readText' | 'writeText' | 'has'>;
  readonly dialog: Pick<Dialog, 'showOpenDialog' | 'showSaveDialog'>;
  readonly nativeTheme: {
    readonly shouldUseDarkColors: boolean;
    on(event: 'updated', listener: () => void): void;
    removeListener(event: 'updated', listener: () => void): void;
  };
  readonly Notification: NotificationApi;
}

export interface ElectronAppOptions {
  readonly window: BrowserWindow;
  readonly appId: string;
  /**
   * The OS keyring, passed explicitly as in the native adapter (no ciphertext file store), and on
   * Linux the global menu bar: `desktop: await import('@kgx/platform-desktop')`.
   */
  readonly desktop?: Pick<DesktopServices, 'createKeyringEntry' | 'openSystemMenuBar'>;
  readonly secrets?: (service: string, account: string) => Promise<SecretEntry>;
  readonly platform?: PlatformInfo;
  /** Defaults to Electron's main-process APIs; injectable for conformance testing. */
  readonly electron?: ElectronMainApis;
  /** Quit, single instance and launch requests: `captureElectronLaunch(app)`, before ready. */
  readonly launch?: ElectronLaunch;
}

export interface ElectronMainAppHost extends AppHost {
  dispose(): void;
}

const NO_LAUNCH = 'call captureElectronLaunch(app) before app.whenReady() and pass it as launch';

/** Creates the privileged port in main. Bind it to an attached ElectronIpcRouter for a renderer. */
export async function createElectronMainHost(
  options: ElectronAppOptions,
): Promise<ElectronMainAppHost> {
  const api = options.electron ?? (await import('electron'));
  const os = operatingSystemOf(process.platform);
  if (!os) throw new Error('Electron app host needs a desktop OS.');
  const platform = options.platform ?? { os, engine: 'electron', version: release() };
  const { window } = options;
  let disposed = false;
  const live = () => {
    if (disposed || window.isDestroyed()) throw new Error('Electron app window is closed.');
  };
  live();
  const notifications = electronNotifications(api.Notification, platform, options.appId);
  const shell = electronShell(api, platform, live, {
    window,
    openSystemMenuBar: options.desktop?.openSystemMenuBar,
  });
  const changes = new Set<(scheme: ColorScheme) => void>();
  const scheme = (): ColorScheme => (api.nativeTheme.shouldUseDarkColors ? 'dark' : 'light');
  const updated = () => {
    for (const listener of changes) listener(scheme());
  };
  api.nativeTheme.on('updated', updated);
  const openEntry = options.secrets ?? options.desktop?.createKeyringEntry.bind(options.desktop);
  const entry = (account: string) => {
    live();
    if (!openEntry) throw new Error('No OS keyring was provided.');
    return openEntry(options.appId, account);
  };
  const host: ElectronMainAppHost = {
    platform,
    window: {
      support: { supported: true },
      async setTitle(title) {
        live();
        window.setTitle(title);
      },
      async activate() {
        live();
        window.show();
        window.focus();
      },
      async minimize() {
        live();
        window.minimize();
      },
      async zoom() {
        live();
        if (window.isMaximized()) window.unmaximize();
        else window.maximize();
      },
      async toggleFullscreen() {
        live();
        window.setFullScreen(!window.isFullScreen());
      },
      async state() {
        live();
        const [width, height] = window.getContentSize();
        return {
          width,
          height,
          active: window.isFocused(),
          fullscreen: window.isFullScreen(),
          maximized: window.isMaximized(),
          insets: { top: 0, right: 0, bottom: 0, left: 0 },
        };
      },
    },
    clipboard: {
      support: { supported: true },
      async readText() {
        live();
        return (await api.clipboard.has('text/plain')) ? api.clipboard.readText() : null;
      },
      async writeText(text) {
        live();
        await api.clipboard.writeText(text);
      },
    },
    notifications: notifications.service,
    dialogs: electronDialogs(api.dialog, window, live, platform),
    secureStorage: openEntry
      ? {
          support: { supported: true },
          get: async (account) => (await entry(account)).getPassword(),
          set: async (account, secret) => (await entry(account)).setPassword(secret),
          delete: async (account) => (await entry(account)).deleteCredential(),
        }
      : unavailableSecureStorage(
          platform,
          "pass desktop: await import('@kgx/platform-desktop') (or secrets) for the OS keyring",
        ),
    appearance: {
      support: { supported: true },
      async colorScheme() {
        live();
        return scheme();
      },
      onChange(listener) {
        live();
        changes.add(listener);
        return () => {
          changes.delete(listener);
        };
      },
    },
    lifecycle: options.launch?.lifecycle ?? unavailableLifecycle(platform, NO_LAUNCH),
    instance: options.launch?.instance ?? unavailableInstance(platform, NO_LAUNCH),
    launch: options.launch?.launch ?? unavailableLaunch(platform, NO_LAUNCH),
    applicationMenu: shell.applicationMenu,
    tray: shell.tray,
    power: shell.power,
    dispose() {
      if (disposed) return;
      disposed = true;
      window.removeListener('closed', host.dispose);
      api.nativeTheme.removeListener('updated', updated);
      changes.clear();
      notifications.dispose();
      shell.dispose();
    },
  };
  window.once('closed', host.dispose);
  registerCapabilities({
    ...Object.fromEntries(SERVICE_NAMES.map((name) => [name, host[name].support.supported])),
    'files.open': host.dialogs.files?.openSupport.supported ?? false,
    'files.save': host.dialogs.files?.saveSupport.supported ?? false,
  });
  return host;
}
