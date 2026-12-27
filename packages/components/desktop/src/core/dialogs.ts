/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FileFilter, FileSidebarSection, FileSystemAdapter } from '@kgx/ui';
import type { MediaBridge } from '../programs/media/types.js';
import type { Port, VolumesPort } from './ports.js';
import { createValue } from './value.js';

/** Filter option shown in the unified YuzuOS file picker. */
export interface FileDialogFilter {
  readonly name: string;
  /** Lowercase extensions without leading dots (e.g. `['ttf', 'otf', 'ttc']`). */
  readonly extensions?: readonly string[];
  readonly accept?: (name: string) => boolean;
}

export interface OpenFileDialogOptions {
  readonly title?: string;
  readonly prompt?: string;
  readonly folder?: string;
  readonly multiple?: boolean;
  readonly directories?: boolean;
  readonly filters?: readonly FileDialogFilter[];
  readonly defaultFilter?: number;
  /** Optional browser `accept` filter passed to the simulator's "From Computer…" import button. */
  readonly hostAccept?: string;
}

export interface SaveFileDialogOptions {
  readonly title?: string;
  readonly prompt?: string;
  readonly folder?: string;
  readonly defaultName?: string;
  readonly filters?: readonly FileDialogFilter[];
}

export interface FileDialogRequest {
  readonly id: number;
  readonly purpose: 'open' | 'folder' | 'save';
  readonly title?: string;
  readonly prompt?: string;
  readonly folder?: string;
  readonly multiple?: boolean;
  readonly defaultName?: string;
  readonly filters?: readonly FileDialogFilter[];
  readonly defaultFilter?: number;
  readonly hostAccept?: string;
  readonly resolve: (paths: readonly string[] | null) => void;
}

/** Unified OS-wide file open / folder / save panel port backed by the system VFS or real disk. */
export interface FileDialogsPort extends Port<FileDialogRequest | null> {
  readonly disk: FileSystemAdapter;
  readonly media?: MediaBridge;
  readonly places?: readonly FileSidebarSection[];
  readonly volumes?: VolumesPort;
  readonly home: string;
  readonly openPaths: (options?: OpenFileDialogOptions) => Promise<readonly string[] | null>;
  readonly savePath: (options?: SaveFileDialogOptions) => Promise<string | null>;
  readonly respond: (paths: readonly string[] | null) => void;
  /** Optional simulator hook that copies files from the physical host into a VFS folder. */
  readonly importToDirectory?: (directoryId: string, accept?: string) => Promise<readonly string[]>;
}

/** Converts a `FileDialogFilter` into the `FileFilter` predicate accepted by `@kgx/ui` `FileChooser`. */
export function fileFilterOf(filter: FileDialogFilter): FileFilter {
  const exts = filter.extensions?.map((ext) => ext.toLowerCase().replace(/^\./, ''));
  return {
    name: filter.name,
    accepts: (entry) => {
      if (filter.accept) return filter.accept(entry.name);
      if (!exts || exts.length === 0) return true;
      const lower = entry.name.toLowerCase();
      return exts.some((ext) => lower.endsWith(`.${ext}`));
    },
  };
}

export interface CreateFileDialogsOptions {
  readonly disk: FileSystemAdapter;
  readonly media?: MediaBridge;
  readonly places?: readonly FileSidebarSection[];
  readonly volumes?: VolumesPort;
  readonly home?: string;
  readonly importToDirectory?: (directoryId: string, accept?: string) => Promise<readonly string[]>;
}

/** Creates an OS-level `FileDialogsPort` that queues and presents unified macOS Open/Save panels. */
export function createFileDialogs(options: CreateFileDialogsOptions): FileDialogsPort {
  const current = createValue<FileDialogRequest | null>(null);
  const queue: FileDialogRequest[] = [];
  let nextId = 1;

  const presentNext = (): void => {
    if (current.state() !== null) return;
    const next = queue.shift() ?? null;
    if (next) current.set(() => next);
  };

  const enqueue = (
    request: Omit<FileDialogRequest, 'id' | 'resolve'>,
  ): Promise<readonly string[] | null> =>
    new Promise((resolve) => {
      queue.push({ ...request, id: nextId++, resolve });
      presentNext();
    });

  const respond = (paths: readonly string[] | null): void => {
    const active = current.state();
    if (!active) return;
    current.set(() => null);
    active.resolve(paths);
    presentNext();
  };

  return {
    state: current.state,
    subscribe: current.subscribe,
    disk: options.disk,
    ...(options.media ? { media: options.media } : {}),
    ...(options.places ? { places: options.places } : {}),
    ...(options.volumes ? { volumes: options.volumes } : {}),
    home: options.home ?? options.disk.rootId,
    ...(options.importToDirectory ? { importToDirectory: options.importToDirectory } : {}),
    openPaths: (opts = {}) =>
      enqueue({
        purpose: opts.directories ? 'folder' : 'open',
        ...(opts.title ? { title: opts.title } : {}),
        ...(opts.prompt ? { prompt: opts.prompt } : {}),
        ...(opts.folder ? { folder: opts.folder } : {}),
        multiple: opts.multiple === true && !opts.directories,
        ...(opts.filters ? { filters: opts.filters } : {}),
        ...(opts.defaultFilter !== undefined ? { defaultFilter: opts.defaultFilter } : {}),
        ...(opts.hostAccept ? { hostAccept: opts.hostAccept } : {}),
      }),
    savePath: async (opts = {}) => {
      const result = await enqueue({
        purpose: 'save',
        ...(opts.title ? { title: opts.title } : {}),
        ...(opts.prompt ? { prompt: opts.prompt } : {}),
        ...(opts.folder ? { folder: opts.folder } : {}),
        ...(opts.defaultName ? { defaultName: opts.defaultName } : {}),
        ...(opts.filters ? { filters: opts.filters } : {}),
      });
      return result?.[0] ?? null;
    },
    respond,
  };
}
