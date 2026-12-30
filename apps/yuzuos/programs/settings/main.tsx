/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  createValue,
  keepEmojiArtIn,
  type BluetoothPort,
  type DisplaysPort,
  type Value,
  type WifiPort,
  ShortcutManager,
} from '@kgx/desktop';
import {
  AboutPage,
  FIRST_PAGE,
  internetPage,
  linkToAccount,
  SettingsApp,
  splitLinks,
  StorageUses,
  type WallpaperHostPort,
} from '@kgx/desktop/programs';
import { DBusConnection } from '@kgx/platform-desktop';
import { defineProgram } from '@kgx/yuzu-host/program';
import { applyTimeLocale } from './locale.js';
import { mailFile, systemFolder } from '../../src/apps/folders.js';
import { appIdOf } from '../../src/programs/names.js';
import { followAccounts } from '../../src/services/mail/here/accounts.js';
import {borrowAudio} from '../../src/services/cast/shared.js'
import { settingsFrom } from '../../src/host/settings.js';
import { Service, systemBus } from '../../src/services/bus.js';
import type { Headsets } from '../../src/services/bluetooth/headsets.js';
import { borrowHeadsets, HEADSETS } from '../../src/services/bluetooth/shared.js';
import { openBluetooth } from '../../src/services/bluetooth/manager.js';
import { borrowDisplays, DISPLAYS } from '../../src/services/displays/shared.js';
import { openWifi } from '../../src/services/network/manager.js';
import { startStorage } from '../../src/services/storage/start.js';
import { startInfo } from '../../src/services/sysinfo/start.js';
import { openShortcutsConfig } from '../../src/services/system/shortcuts-config.js';
import {
  discoverDiskWallpapers,
  importDiskWallpaper,
} from '../../src/services/system/wallpapers.js';

const report = (error: unknown): void => console.error(`Settings: ${String(error)}`);
const bundledWallpapers = systemFolder(process.env, 'share/yuzuos/wallpapers');
const emoji = systemFolder(process.env, 'share/yuzuos/emoji');

if (emoji !== undefined) keepEmojiArtIn(emoji);

interface Opened<T> {
  readonly port: T;
  readonly stop: () => void;
}

/** A service of the computer. This program is a process of its own and asks the service itself. */
function follow<T>(
  name: string,
  start: (service: Service) => Promise<Opened<T>>,
  busOf: () => Promise<DBusConnection> = systemBus,
) {
  const port = createValue<T | undefined>(undefined);
  let stop: (() => void) | undefined;
  let over = false;
  const open = async (): Promise<void> => {
    const bus = await busOf();
    if (over || !(await bus.hasOwner(name))) {
      bus.close();
      return;
    }
    const service = await start(new Service(bus, name));
    stop = service.stop;
    if (over) stop();
    else port.set(() => service.port);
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
/** The shell speaks with headphones. Without it there is only what Bluetooth itself says of them. */
async function shellHeadsets(): Promise<Headsets | undefined> {
  try {
    const bus = await DBusConnection.session({ ...process.env });
    if (!(await bus.hasOwner(HEADSETS))) {
      bus.close();
      return undefined;
    }
    const headsets = await borrowHeadsets(new Service(bus, HEADSETS), report);
    return {
      ...headsets,
      stop: () => {
        headsets.stop();
        bus.close();
      },
    };
  } catch (error) {
    report(error);
    return undefined;
  }
}

const useFollowed = <T,>({ subscribe, state }: Value<T>): T =>
  React.useSyncExternalStore(subscribe, state, state);

interface SettingsProps extends Omit<
  React.ComponentProps<typeof SettingsApp>,
  'wifi' | 'bluetooth' | 'displays'
> {
  readonly wifi: Value<WifiPort | undefined>;
  readonly bluetooth: Value<BluetoothPort | undefined>;
  readonly displays: Value<DisplaysPort | undefined>;
}

function Settings({ wifi, bluetooth, displays, ...props }: SettingsProps) {
  return (
    <SettingsApp
      {...props}
      wifi={useFollowed(wifi)}
      bluetooth={useFollowed(bluetooth)}
      displays={useFollowed(displays)}
    />
  );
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
    const accounts = followAccounts({
      file: mailFile(process.env),
      open: (id) =>
        void host.registry.open(appIdOf('mail'), [linkToAccount(id)]).catch(report),
      report,
    });
    const disks = startStorage(host.fs.places, report);
    const info = startInfo({
      storage: disks.port,
      wishes: () => settings.state().wishes,
      report,
    });
    const more = [
      {
        id: 'About',
        label: 'About',
        icon: 'info',
        content: (
          <AboutPage
            port={info}
            onReport={() => void host.registry.open(appIdOf('sysinfo'), []).catch(report)}
          />
        ),
      } as const,
      internetPage(accounts.port),
      {
        id: 'Storage',
        label: 'Storage',
        icon: 'folder',
        content: <StorageUses storage={disks.port} />,
      } as const,
    ];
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
    const audio=process.platform==='linux'?borrowAudio(host.ipc,report):undefined
    const wifi = follow('org.freedesktop.NetworkManager', (service) => openWifi(service, report));
    const bluetooth = follow('org.bluez', async (service) => {
      const headsets = await shellHeadsets();
      return openBluetooth(service, report, headsets ? { headsets } : {});
    });
    const displays = follow(
      DISPLAYS,
      (shell) => borrowDisplays(shell, report),
      () => DBusConnection.session({ ...process.env }),
    );
    const notify = (): void => {
      host.notifications
        .notify({ tag: 'try', title: 'Tea is ready', body: 'Four minutes have passed.' })
        .catch(report);
    };
    return {
      render: (window) => (
        <Settings
          audio={audio}
          wifi={wifi.port}
          bluetooth={bluetooth.port}
          displays={displays.port}
          copy={(text) => void host.clipboard.writeText(text).catch(report)}
          window={window}
          settings={settings}
          notify={notify}
          page={page}
          more={more}
          keepKey={desktop.keepKey}
          wallpapers={wallpapers}
          shortcuts={shortcuts}
        />
      ),
      open,
      stop: () => {
        audio?.stop();
        wifi.stop();
        bluetooth.stop();
        displays.stop();
        accounts.stop();
        disks.stop();
        stopShortcutsWatch();
        shortcuts.dispose();
      },
    };
  },
});
