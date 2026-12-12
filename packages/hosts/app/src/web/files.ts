/* SPDX-License-Identifier: Apache-2.0. */
import type { PlatformInfo } from '../platform.js';
import { unavailableFileDialogs, type FileDialogService } from '../port/files.js';
import type { SaveDialogOptions } from '../port/services.js';
import type { WebEnvironment } from './browser.js';
import { inputFilePicker } from './input.js';

function cancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function filters(options: SaveDialogOptions) {
  return options.filters?.map(({ name, extensions }) => ({
    description: name,
    accept: {
      'application/octet-stream': extensions.map((extension) =>
        extension.startsWith('.') ? extension : `.${extension}`,
      ),
    },
  }));
}

export function webFileDialogs(
  env: WebEnvironment,
  platform: PlatformInfo,
  live: () => void,
): { service: FileDialogService; dispose(): void } {
  const pickers = env.pickers;
  const open = env.secureContext ? pickers?.showOpenFilePicker : undefined;
  const save = env.secureContext ? pickers?.showSaveFilePicker : undefined;
  const input = env.document ? inputFilePicker(env.document, env.userActivation, live) : undefined;
  const noOpen = unavailableFileDialogs(
    platform,
    env.secureContext
      ? 'showOpenFilePicker is unavailable in this browser'
      : 'file pickers require a secure browser context',
  );
  const noSave = unavailableFileDialogs(
    platform,
    env.secureContext
      ? 'showSaveFilePicker is unavailable in this browser'
      : 'file pickers require a secure browser context',
  );
  return {
    dispose: () => input?.dispose(),
    service: {
      openSupport: typeof open === 'function' || input ? { supported: true } : noOpen.openSupport,
      saveSupport: typeof save === 'function' ? { supported: true } : noSave.saveSupport,
      open:
        typeof open === 'function'
          ? async (options) => {
              live();
              let handles;
              try {
                handles = await open.call(pickers, { multiple: options?.multiple ?? false });
              } catch (error) {
                if (cancelled(error)) return null;
                throw error;
              }
              live();
              if (!handles.length) return null;
              const files = await Promise.all(
                handles.map(async (handle) => {
                  const file = await handle.getFile();
                  live();
                  const bytes = new Uint8Array(await file.arrayBuffer());
                  live();
                  return { name: file.name, bytes };
                }),
              );
              return files;
            }
          : input
            ? async (options) => {
                const selected = await input.pick(options?.multiple ?? false);
                live();
                if (!selected) return null;
                return Promise.all(
                  selected.map(async (file) => {
                    const bytes = new Uint8Array(await file.arrayBuffer());
                    live();
                    return { name: file.name, bytes };
                  }),
                );
              }
            : noOpen.open,
      save:
        typeof save === 'function'
          ? async (options, bytes) => {
              live();
              if (!(bytes instanceof Uint8Array))
                throw new TypeError('File contents must be bytes.');
              const contents = new Uint8Array(bytes);
              let handle;
              try {
                handle = await save.call(pickers, {
                  suggestedName: options.defaultName,
                  types: filters(options),
                });
              } catch (error) {
                if (cancelled(error)) return null;
                throw error;
              }
              live();
              const stream = await handle.createWritable();
              try {
                live();
                await stream.write(contents);
                live();
                await stream.close();
              } catch (error) {
                try {
                  await stream.abort(error);
                } catch (cleanup) {
                  throw new AggregateError([error, cleanup], 'File write and cleanup failed.');
                }
                throw error;
              }
              return { name: handle.name };
            }
          : noSave.save,
    },
  };
}
