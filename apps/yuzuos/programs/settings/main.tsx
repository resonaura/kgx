/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fileURLToPath } from 'node:url';
import { createValue } from '@kgx/desktop';
import { FIRST_PAGE, SettingsApp, splitLinks, type WallpaperHostPort } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { settingsFrom } from '../../src/host/settings.js';
import {
  discoverDiskWallpapers,
  importDiskWallpaper,
} from '../../src/services/system/wallpapers.js';

const report = (error: unknown): void => console.error(`Settings: ${String(error)}`);
const bundledWallpapers = fileURLToPath(new URL('../../share/yuzuos/wallpapers', import.meta.url));

export default defineProgram({
  start: ({ desktop, host, files }) => {
    const page = createValue<string>(FIRST_PAGE);
    const open = (given: readonly string[]): void => {
      const link = splitLinks(given).links.findLast(({ kind }) => kind === 'page');
      if (link) page.set(() => link.name);
    };
    open(files);
    const settings = settingsFrom(desktop, report);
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
    const notify = (): void => {
      host.notifications
        .notify({ tag: 'try', title: 'Tea is ready', body: 'Four minutes have passed.' })
        .catch(report);
    };
    return {
      render: (window) => (
        <SettingsApp
          window={window}
          settings={settings}
          notify={notify}
          page={page}
          keepKey={desktop.keepKey}
          wallpapers={wallpapers}
        />
      ),
      open,
    };
  },
});
