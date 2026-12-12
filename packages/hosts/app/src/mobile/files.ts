/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import { unavailableFileDialogs, type FileDialogService } from '../port/files.js';
import type { MobileModules } from './modules.js';

function cancelled(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code: unknown = Reflect.get(error, 'code');
  return code === 'ERR_PICKER_CANCELLED' || code === 'ERR_FILE_PICKING_CANCELLED';
}

export function mobileFiles(
  modules: MobileModules,
  platform: PlatformInfo,
  live: () => void,
): FileDialogService {
  const fs = modules.FileSystem;
  const picker = modules.DocumentPicker;
  const directory = fs?.Directory;
  const noOpen = unavailableFileDialogs(platform, 'pass expo-document-picker and expo-file-system');
  const noSave = unavailableFileDialogs(
    platform,
    'pass expo-file-system with Directory.pickDirectoryAsync',
  );
  const canOpen = typeof fs?.File === 'function' && typeof picker?.getDocumentAsync === 'function';
  const canSave = typeof directory?.pickDirectoryAsync === 'function';
  let picking = false;
  const enter = () => {
    live();
    if (picking) throw new Error('A mobile file picker is already open.');
    picking = true;
  };
  return {
    openSupport: canOpen ? { supported: true } : noOpen.openSupport,
    saveSupport: canSave ? { supported: true } : noSave.saveSupport,
    open:
      canOpen && fs && picker
        ? async (options) => {
            enter();
            try {
              const selected = await picker.getDocumentAsync({
                multiple: options?.multiple ?? false,
                copyToCacheDirectory: true,
              });
              live();
              if (selected.canceled) return null;
              return await Promise.all(
                selected.assets.map(async (asset) => {
                  const bytes = new Uint8Array(await new fs.File(asset.uri).bytes());
                  live();
                  return { name: asset.name, bytes };
                }),
              );
            } finally {
              picking = false;
            }
          }
        : noOpen.open,
    save:
      canSave && directory
        ? async (options, bytes) => {
            live();
            if (!(bytes instanceof Uint8Array)) throw new TypeError('File contents must be bytes.');
            const name = options.defaultName;
            if (
              !name ||
              name === '.' ||
              name === '..' ||
              /[\\/]/.test(name) ||
              Array.from(name).some((character) => character.charCodeAt(0) < 32)
            )
              throw new TypeError('Export requires a single filename.');
            const contents = new Uint8Array(bytes);
            enter();
            try {
              let selected;
              try {
                selected = await directory.pickDirectoryAsync();
              } catch (error) {
                if (cancelled(error)) return null;
                throw error;
              }
              live();
              if (selected.list().some((entry) => entry.name === name))
                throw new Error(
                  'An export with this name already exists in the selected directory.',
                );
              const file = selected.createFile(name, 'application/octet-stream');
              await file.write(contents);
              return { name: file.name };
            } finally {
              picking = false;
            }
          }
        : noSave.save,
  };
}
