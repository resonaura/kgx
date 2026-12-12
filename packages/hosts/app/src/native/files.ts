/* SPDX-License-Identifier: Apache-2.0. */
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { PlatformInfo } from '../platform.js';
import {
  unavailableFileDialogs,
  type FileDialogService,
  type OpenFilesOptions,
} from '../port/files.js';
import type { SaveDialogOptions } from '../port/services.js';

interface FilePickers {
  readonly open?: (options?: OpenFilesOptions) => Promise<readonly string[] | null>;
  readonly save?: (options: SaveDialogOptions) => Promise<string | null>;
  readonly before?: () => void;
}

/** Used by native and Electron; results contain names/bytes rather than OS paths. */
export function nodeFileDialogs(pickers: FilePickers, platform: PlatformInfo): FileDialogService {
  const noOpen = unavailableFileDialogs(platform, 'no file picker is available');
  const noSave = unavailableFileDialogs(platform, 'no save picker is available');
  const { open, save } = pickers;
  return {
    openSupport: open ? { supported: true } : noOpen.openSupport,
    saveSupport: save ? { supported: true } : noSave.saveSupport,
    open: open
      ? async (options) => {
          pickers.before?.();
          const paths = await open(options);
          if (!paths?.length) return null;
          return Promise.all(
            paths.map(async (path) => ({
              name: basename(path),
              bytes: new Uint8Array(await readFile(path)),
            })),
          );
        }
      : noOpen.open,
    save: save
      ? async (options, bytes) => {
          if (!(bytes instanceof Uint8Array)) throw new TypeError('File contents must be bytes.');
          // Buffer.slice() is a view; copy before the picker yields to application code.
          const contents = new Uint8Array(bytes);
          pickers.before?.();
          const path = await save(options);
          if (path === null) return null;
          await writeFile(path, contents);
          return { name: basename(path) };
        }
      : noSave.save,
  };
}
