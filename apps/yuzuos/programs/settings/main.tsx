/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { createValue, keepEmojiArtIn, type WifiPort, ShortcutManager } from '@kgx/desktop';
import { FIRST_PAGE, SettingsApp, splitLinks, type WallpaperHostPort } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { applyTimeLocale } from './locale.js';
import { systemFolder } from '../../src/apps/folders.js';
import { settingsFrom } from '../../src/host/settings.js';
import { Service, systemBus } from '../../src/services/bus.js';
import { openWifi } from '../../src/services/network/manager.js';
import { openShortcutsConfig } from '../../src/services/system/shortcuts-config.js';
import {
  discoverDiskWallpapers,
  importDiskWallpaper,
} from '../../src/services/system/wallpapers.js';

const report = (error: unknown): void => console.error(`Settings: ${String(error)}`);
const bundledWallpapers = systemFolder(process.env, 'share/yuzuos/wallpapers');
const emoji = systemFolder(process.env, 'share/yuzuos/emoji');

if (emoji !== undefined) keepEmojiArtIn(emoji);

const NETWORK = 'org.freedesktop.NetworkManager';

/** Wi-Fi of the computer. This program is a process of its own and asks the service itself. */
function followWifi() {
  const port = createValue<WifiPort | undefined>(undefined);
  let stop: (() => void) | undefined;
  let over = false;
  const open = async (): Promise<void> => {
    const bus = await systemBus();
    if (over || !(await bus.hasOwner(NETWORK))) {
      bus.close();
      return;
    }
    const wifi = await openWifi(new Service(bus, NETWORK), report);
    stop = () => {
      wifi.stop();
      bus.close();
    };
    if (over) stop();
    else port.set(() => wifi.port);
  };
  if (process.platform === 'linux') open().catch(report);
  return {
    port,
    stop: () => {
      over = true;
      stop?.();
    },
  };
}

function Settings({
  wifi,
  ...props
}: Omit<React.ComponentProps<typeof SettingsApp>, 'wifi'> & {
  readonly wifi: ReturnType<typeof followWifi>['port'];
}) {
  const port = React.useSyncExternalStore(wifi.subscribe, wifi.state, wifi.state);
  return <SettingsApp {...props} wifi={port} />;
}

export default defineProgram({
  start: ({ desktop, host, files }) => {
    const page = createValue<string>(FIRST_PAGE);
    const open = (given: readonly string[]): void => {
      const link = splitLinks(given).links.findLast(({ kind }) => kind === 'page');
      if (link) page.set(() => link.name);
    };
    open(files);
    const settings = {
      ...settingsFrom(desktop, report),
      applyTimeLocale: process.platform === 'linux' ? applyTimeLocale : undefined,
    };
    const shortcutsConfig = openShortcutsConfig(process.env, (msg) => report(msg));
    const shortcuts = new ShortcutManager({ store: shortcutsConfig.store });
    const stopShortcutsWatch = shortcutsConfig.watch((raw) => shortcuts.reloadJson(raw));
    const searchPaths = discoverDiskWallpapers({
      env: process.env,
      bundled: bundledWallpapers,
      extra: settings.state().wishes.wallpaperFolders,
      report,
    });
    const wallpapers: WallpaperHostPort = {
      searchPaths,
      pickPhotos: async () => {
        try {
          const chosen = await host.dialogs.openPaths({
            files: true,
            multiple: true,
            prompt: 'Add Wallpaper',
          });
          if (!chosen || chosen.length === 0) return [];
          return chosen
            .filter((filePath) => /\.(webp|png|jpe?g|avif)$/i.test(filePath))
            .map((filePath) => importDiskWallpaper(filePath, process.env));
        } catch (error) {
          report(error);
          return [];
        }
      },
      pickFolder: async () => {
        try {
          const chosen = await host.dialogs.openPaths({
            directories: true,
            multiple: false,
            prompt: 'Add Folder',
          });
          const folder = chosen?.[0] ?? null;
          if (folder) {
            discoverDiskWallpapers({
              env: process.env,
              bundled: bundledWallpapers,
              extra: [...settings.state().wishes.wallpaperFolders, folder],
              report,
            });
          }
          return folder;
        } catch (error) {
          report(error);
          return null;
        }
      },
    };
    const wifi = followWifi();
    const notify = (): void => {
      host.notifications
        .notify({ tag: 'try', title: 'Tea is ready', body: 'Four minutes have passed.' })
        .catch(report);
    };
    return {
      render: (window) => (
        <Settings
          wifi={wifi.port}
          copy={(text) => void host.clipboard.writeText(text).catch(report)}
          window={window}
          settings={settings}
          notify={notify}
          page={page}
          keepKey={desktop.keepKey}
          wallpapers={wallpapers}
          shortcuts={shortcuts}
        />
      ),
      open,
      stop: () => {
        wifi.stop();
        stopShortcutsWatch();
        shortcuts.dispose();
      },
    };
  },
});
