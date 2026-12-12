/* SPDX-License-Identifier: Apache-2.0. */
import { configurePlatform, registerCapabilities } from '../platform.js';
import { SERVICE_NAMES, type AppHost } from '../port/services.js';
import {
  unavailableApplicationMenu,
  unavailableDialogs,
  unavailableInstance,
  unavailablePower,
  unavailableTray,
  unavailableLaunch,
  unavailableLifecycle,
  unavailableSecureStorage,
  unavailableWindow,
} from '../port/unavailable.js';
import { browserEnvironment, type WebAppOptions } from './browser.js';
import { webAppearance } from './appearance.js';
import { webClipboard } from './clipboard.js';
import { webFileDialogs } from './files.js';
import { webNotifications } from './notifications.js';

export type { WebAppOptions, WebEnvironment, WebFilePickers, WebWritable } from './browser.js';
export type { WebNotificationApi, WebNotificationWorker } from './notice.js';

export interface WebAppHost extends AppHost {
  dispose(): void;
}

/** The browser adapter. Factory construction never requests permission or registers a worker. */
export function createWebAppHost(options: WebAppOptions): WebAppHost {
  if (typeof options.appId !== 'string' || !options.appId.trim())
    throw new TypeError('An app id is required.');
  const env = options.environment ?? browserEnvironment();
  const platform = { os: 'web', engine: 'web' } as const;
  let disposed = false;
  const live = () => {
    if (disposed) throw new Error('Web app host is disposed.');
  };
  const appearance = webAppearance(env, platform, live);
  const files = webFileDialogs(env, platform, live);
  const notifications = webNotifications(
    env,
    { appId: options.appId, serviceWorker: options.serviceWorker },
    platform,
    live,
    () => registerCapabilities({ notifications: false }),
  );
  const host: WebAppHost = {
    platform,
    window: unavailableWindow(
      platform,
      'browsers cannot provide the full desktop window-control API',
    ),
    clipboard: webClipboard(env, platform, live),
    notifications: notifications.service,
    dialogs: {
      ...unavailableDialogs(
        platform,
        'browser file access does not expose OS paths; use fileDialogs(host)',
      ),
      files: files.service,
    },
    secureStorage: unavailableSecureStorage(platform, 'browsers do not expose the OS keyring'),
    appearance: appearance.service,
    lifecycle: unavailableLifecycle(
      platform,
      'a page cannot quit the browser or hold its tab open; use pagehide for cleanup',
    ),
    instance: unavailableInstance(platform, 'every tab is its own instance of a web app'),
    launch: unavailableLaunch(
      platform,
      'a web app is opened by its URL; read location, or a PWA launchQueue, at startup',
    ),
    applicationMenu: unavailableApplicationMenu(platform, 'a page has no application menu'),
    tray: unavailableTray(platform, 'a page cannot add a tray or menu-bar icon'),
    power: unavailablePower(
      platform,
      'browsers do not report sleep, lock or power source to pages; use visibilitychange',
    ),
    dispose() {
      if (disposed) return;
      disposed = true;
      files.dispose();
      appearance.dispose();
      notifications.dispose();
    },
  };
  configurePlatform(platform);
  registerCapabilities({
    ...Object.fromEntries(SERVICE_NAMES.map((name) => [name, host[name].support.supported])),
    'files.open': host.dialogs.files?.openSupport.supported ?? false,
    'files.save': host.dialogs.files?.saveSupport.supported ?? false,
  });
  return host;
}
