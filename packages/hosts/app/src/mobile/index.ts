/* SPDX-License-Identifier: Apache-2.0. */
import { configurePlatform, registerCapabilities, type PlatformInfo } from '../platform.js';
import { SERVICE_NAMES, type AppHost } from '../port/services.js';
import {
  unavailableApplicationMenu,
  unavailableDialogs,
  unavailableLifecycle,
  unavailablePower,
  unavailableTray,
  unavailableWindow,
} from '../port/unavailable.js';
import { mobileLaunch } from './launch.js';
import type { MobileAppOptions } from './modules.js';
import { mobileAppearance, mobileClipboard, mobileSecureStorage } from './services.js';
import { mobileFiles } from './files.js';
import { mobileNotifications } from './notifications.js';

export type {
  MobileAppOptions,
  MobileModules,
  MobileClipboard,
  MobileAppearance,
  MobileSecureStore,
  MobileFile,
  MobileFileSystem,
  MobileDocumentPicker,
} from './modules.js';
export type { MobileNotifications, MobileNoticeResponse, MobilePermission } from './notice.js';
export type { MobileLinking } from './launch.js';
export interface MobileAppHost extends AppHost {
  dispose(): void;
}

/** The app passes its Expo modules explicitly; loading this entry never loads React Native in a browser. */
export async function createMobileAppHost(options: MobileAppOptions): Promise<MobileAppHost> {
  const { appId } = options;
  const appName = options.appName ?? appId;
  if (typeof appId !== 'string' || !appId.trim()) throw new TypeError('An app id is required.');
  const modules = { ...options.modules };
  const os = modules.Platform.OS;
  if (os !== 'ios' && os !== 'android')
    throw new TypeError(
      'The mobile adapter requires iOS or Android; use the web adapter in browsers.',
    );
  const platform: PlatformInfo = {
    os,
    engine: 'mobile',
    version:
      typeof modules.Platform.Version === 'string' ||
      (typeof modules.Platform.Version === 'number' && Number.isFinite(modules.Platform.Version))
        ? String(modules.Platform.Version)
        : undefined,
  };
  let disposed = false;
  const live = () => {
    if (disposed) throw new Error('Mobile app host is disposed.');
  };
  const secureStorage = await mobileSecureStorage(modules.SecureStore, appId, platform, live);
  const appearance = mobileAppearance(modules.Appearance, platform, live);
  const notifications = mobileNotifications(modules.Notifications, appId, appName, platform, live);
  const files = mobileFiles(modules, platform, live);
  const launch = mobileLaunch(modules.Linking, platform);
  const host: MobileAppHost = {
    platform,
    window: unavailableWindow(
      platform,
      'iOS and Android do not expose the full desktop window-control API',
    ),
    dialogs: {
      ...unavailableDialogs(
        platform,
        'mobile document providers expose URIs, not desktop OS paths; use fileDialogs(host)',
      ),
      files,
    },
    clipboard: mobileClipboard(modules.Clipboard, platform, live),
    secureStorage,
    appearance: appearance.service,
    notifications: notifications.service,
    lifecycle: unavailableLifecycle(
      platform,
      'iOS and Android end apps themselves; save state when AppState turns background',
    ),
    // The OS runs one instance of an app; a link opened while it runs arrives through `launch`.
    instance: {
      support: { supported: true },
      requestLock: async () => {
        live();
        return true;
      },
      onSecondLaunch: () => () => {},
    },
    launch: launch.service,
    applicationMenu: unavailableApplicationMenu(platform, 'mobile apps have no menu bar'),
    tray: unavailableTray(platform, 'mobile OSes have no tray'),
    power: unavailablePower(platform, 'not wired to the mobile adapter yet'),
    dispose() {
      if (disposed) return;
      disposed = true;
      appearance.dispose();
      notifications.dispose();
      launch.dispose();
    },
  };
  configurePlatform(platform);
  registerCapabilities({
    ...Object.fromEntries(SERVICE_NAMES.map((name) => [name, host[name].support.supported])),
    'files.open': files.openSupport.supported,
    'files.save': files.saveSupport.supported,
  });
  return host;
}
