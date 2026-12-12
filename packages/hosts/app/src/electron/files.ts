/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import { unavailableFileDialogs, type FileDialogService, type PickedFile } from '../port/files.js';
import type { AppDescription, AppRequest } from './protocol.js';

function fileName(value: unknown): string {
  if (!value || typeof value !== 'object') throw new Error('Invalid file result.');
  const name: unknown = Reflect.get(value, 'name');
  if (typeof name !== 'string') throw new Error('Invalid file name.');
  return name;
}

/** Portable file results contain names and copied bytes. */
export function rendererFileDialogs(
  description: AppDescription['files'],
  platform: PlatformInfo,
  invoke: (request: AppRequest) => Promise<unknown>,
): FileDialogService {
  const absent = unavailableFileDialogs(
    platform,
    'the main process does not expose portable file dialogs',
  );
  if (!description) return absent;
  const noOpen = description.openSupport.supported
    ? absent
    : unavailableFileDialogs(platform, description.openSupport.reason);
  const noSave = description.saveSupport.supported
    ? absent
    : unavailableFileDialogs(platform, description.saveSupport.reason);
  return {
    ...description,
    open: description.openSupport.supported
      ? async (options) => {
          const result = await invoke({ op: 'files.open', args: [options] });
          if (result === null) return null;
          if (!Array.isArray(result)) throw new Error('Invalid picked files.');
          return result.map((item: unknown): PickedFile => {
            const name = fileName(item);
            if (!item || typeof item !== 'object') throw new Error('Invalid picked file.');
            const bytes: unknown = Reflect.get(item, 'bytes');
            if (!(bytes instanceof Uint8Array)) throw new Error('Invalid picked file bytes.');
            return { name, bytes };
          });
        }
      : noOpen.open,
    save: description.saveSupport.supported
      ? async (options, bytes) => {
          if (!(bytes instanceof Uint8Array)) throw new TypeError('File contents must be bytes.');
          const contents = new Uint8Array(bytes);
          const result = await invoke({ op: 'files.save', args: [options, contents] });
          if (result === null) return null;
          return { name: fileName(result) };
        }
      : noSave.save,
  };
}
