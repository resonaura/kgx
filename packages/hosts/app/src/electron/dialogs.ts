/* SPDX-License-Identifier: Apache-2.0. */
import { join } from 'node:path';
import type { BrowserWindow, Dialog } from 'electron';
import type { PlatformInfo } from '../platform.js';
import type { DialogService } from '../port/services.js';
import { nodeFileDialogs } from '../native/files.js';

export function electronDialogs(
  api: Pick<Dialog, 'showOpenDialog' | 'showSaveDialog'>,
  window: BrowserWindow,
  live: () => void,
  platform: PlatformInfo,
): DialogService {
  const paths: DialogService = {
    support: { supported: true },
    async openPaths(options = {}) {
      live();
      const directories = options.directories === true;
      const files = options.files ?? !directories;
      if (!files && !directories) throw new TypeError('Choose files or directories.');
      const result = await api.showOpenDialog(window, {
        buttonLabel: options.prompt,
        properties: [
          ...(files ? ['openFile' as const] : []),
          ...(directories ? ['openDirectory' as const] : []),
          ...(options.multiple ? ['multiSelections' as const] : []),
        ],
      });
      return result.canceled || result.filePaths.length === 0 ? null : result.filePaths;
    },
    async savePath(options) {
      live();
      const result = await api.showSaveDialog(window, {
        title: options.title,
        defaultPath: options.defaultDirectory
          ? join(options.defaultDirectory, options.defaultName)
          : options.defaultName,
        filters: options.filters?.map((filter) => ({
          name: filter.name,
          extensions: [...filter.extensions],
        })),
      });
      return result.canceled ? null : (result.filePath ?? null);
    },
  };
  return {
    ...paths,
    files: nodeFileDialogs(
      {
        open: (options) => paths.openPaths({ ...options, files: true, directories: false }),
        save: (options) => paths.savePath(options),
        before: live,
      },
      platform,
    ),
  };
}
