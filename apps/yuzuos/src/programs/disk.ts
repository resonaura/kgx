/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { watch, type FSWatcher } from 'node:fs';
import { cp, lstat, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import {
  FileSystemError,
  validateFileName,
  type DirectoryEntry,
  type FileEntry,
  type FileOperation,
  type FileSystemAdapter,
} from '@kgx/ui';
import { orNothing } from '../apps/folders.js';

export interface DiskOptions {
  /** The folder of the wastebasket, with `files` and `info` in it. */
  readonly trash: string;
  /** Opens a file with the program that is for it. */
  readonly open?: (path: string) => void;
}

/** What the file manager may do here. Nothing in it destroys a file for good. */
const OPERATIONS = [
  'createDirectory',
  'createFile',
  'rename',
  'move',
  'copy',
  'duplicate',
  'trash',
  'restore',
] as const satisfies readonly FileOperation['type'][];

const xdgOpen = (path: string): void => {
  const child = spawn('xdg-open', [path], { stdio: 'ignore', detached: true });
  child.once('error', () => undefined);
  child.unref();
};

const exists = async (path: string): Promise<boolean> =>
  (await orNothing(lstat(path))) !== undefined;
const inside = (folder: string, path: string): boolean => {
  const way = relative(folder, path);
  return way === '' || (!way.startsWith('..') && !isAbsolute(way));
};

/** A free name beside others: `Letter copy.txt`, `Letter copy 2.txt`. */
async function freePath(folder: string, name: string): Promise<string> {
  const end = extname(name);
  const stem = basename(name, end);
  for (let at = 0; ; at += 1) {
    const more = at === 0 ? '' : at === 1 ? ' copy' : ` copy ${at}`;
    const path = join(folder, `${stem}${more}${end}`);
    if (!(await exists(path))) return path;
  }
}

/** Says in words what the system says in codes. */
async function told<Value>(work: Promise<Value>): Promise<Value> {
  try {
    return await work;
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? error.code : undefined;
    if (code === 'ENOENT')
      throw new FileSystemError('notFound', 'This item is not there any more.');
    if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
      throw new FileSystemError('readOnly', 'You may not change this place.');
    }
    if (code === 'EXDEV') {
      throw new FileSystemError('invalidDestination', 'That is on another disk: copy it instead.');
    }
    throw error;
  }
}

/** The files of this computer. The id of an entry is its path. */
export function openDisk({ trash, open = xdgOpen }: DiskOptions): FileSystemAdapter {
  const [thrown, notes] = [join(trash, 'files'), join(trash, 'info')];
  const listeners = new Set<() => void>();
  let watched = '';
  let watcher: FSWatcher | undefined;
  const changed = (): void => {
    for (const listener of listeners) listener();
  };
  const follow = (folder: string): void => {
    if (folder === watched) return;
    watcher?.close();
    watched = folder;
    try {
      watcher = watch(folder, changed);
      watcher.on('error', () => watcher?.close());
    } catch {
      // Some disks tell of no changes: what is shown is then as of the last look.
      watcher = undefined;
    }
  };

  const entryOf = async (path: string): Promise<FileEntry> => {
    // A link that leads nowhere is shown as it is.
    const about = (await orNothing(stat(path))) ?? (await lstat(path));
    const shared = {
      id: path,
      name: basename(path) || '/',
      parentId: path === '/' ? null : dirname(path),
      modified: about.mtimeMs,
      created: about.birthtimeMs,
      inTrash: inside(thrown, path),
    };
    return about.isDirectory()
      ? { ...shared, type: 'directory' }
      : { ...shared, type: 'file', size: about.size };
  };
  const parents = async (path: string): Promise<readonly DirectoryEntry[]> => {
    const own = await entryOf(path);
    if (own.type !== 'directory') throw new FileSystemError('invalidData', 'This is no folder.');
    return path === '/' ? [own] : [...(await parents(dirname(path))), own];
  };

  const put = async (from: string, to: string): Promise<FileEntry> => {
    if (from === to) return entryOf(to);
    if (inside(from, to)) {
      throw new FileSystemError('invalidDestination', 'A folder cannot contain itself.');
    }
    if (await exists(to)) {
      throw new FileSystemError('conflict', 'An item with this name already exists.');
    }
    await rename(from, to);
    return entryOf(to);
  };
  const copy = async (from: string, folder: string): Promise<FileEntry> => {
    if (inside(from, folder)) {
      throw new FileSystemError('invalidDestination', 'A folder cannot contain itself.');
    }
    const to = await freePath(folder, basename(from));
    await cp(from, to, {
      recursive: true,
      errorOnExist: true,
      force: false,
      preserveTimestamps: true,
    });
    return entryOf(to);
  };
  const throwAway = async (path: string): Promise<FileEntry> => {
    await mkdir(thrown, { recursive: true, mode: 0o700 });
    await mkdir(notes, { recursive: true, mode: 0o700 });
    const to = await freePath(thrown, basename(path));
    const note = join(notes, `${basename(to)}.trashinfo`);
    const when = new Date().toISOString().slice(0, 19);
    const lines = ['[Trash Info]', `Path=${encodeURI(path)}`, `DeletionDate=${when}`, ''];
    // The note comes first and is new, so that nothing lies there without its way back.
    await writeFile(note, lines.join('\n'), { flag: 'wx', mode: 0o600 });
    try {
      await rename(path, to);
    } catch (error) {
      await rm(note);
      throw error;
    }
    return entryOf(to);
  };
  const restore = async (path: string): Promise<FileEntry> => {
    const note = join(notes, `${basename(path)}.trashinfo`);
    const from = /^Path=(.+)$/m.exec((await orNothing(readFile(note, 'utf8'))) ?? '')?.[1];
    if (dirname(path) !== thrown || from === undefined) {
      throw new FileSystemError('invalidDestination', 'Nothing says where this came from.');
    }
    const back = await put(path, resolve('/', decodeURI(from)));
    await rm(note);
    return back;
  };

  const work = async (operation: FileOperation): Promise<FileEntry | null> => {
    switch (operation.type) {
      case 'createDirectory':
      case 'createFile': {
        validateFileName(operation.name);
        const path = join(operation.parentId, operation.name);
        if (await exists(path)) {
          throw new FileSystemError('conflict', 'An item with this name already exists.');
        }
        if (operation.type === 'createDirectory') await mkdir(path);
        else await writeFile(path, '', { flag: 'wx' });
        return entryOf(path);
      }
      case 'rename':
        validateFileName(operation.name);
        return put(operation.id, join(dirname(operation.id), operation.name));
      case 'move':
        return put(operation.id, join(operation.parentId, basename(operation.id)));
      case 'copy':
        return copy(operation.id, operation.parentId);
      case 'duplicate':
        return copy(operation.id, dirname(operation.id));
      case 'trash':
        return throwAway(operation.id);
      case 'restore':
        return restore(operation.id);
      default:
        throw new FileSystemError('readOnly', 'This is not possible here.');
    }
  };

  return {
    rootId: '/',
    trashId: thrown,
    operations: OPERATIONS,
    list: async (folder, { signal, query }) => {
      if (folder === thrown) await mkdir(thrown, { recursive: true, mode: 0o700 });
      const [path, names] = await told(Promise.all([parents(folder), readdir(folder)]));
      const wanted = query?.trim().toLowerCase() ?? '';
      const shown = names.filter(
        (name) => !name.startsWith('.') && name.toLowerCase().includes(wanted),
      );
      const entries = await Promise.all(
        // What goes while the folder is read is not there any more.
        shown.map((name) => orNothing(entryOf(join(folder, name)))),
      );
      signal.throwIfAborted();
      follow(folder);
      return { path, entries: entries.flatMap((entry) => entry ?? []) };
    },
    execute: async (operation, signal) => {
      signal.throwIfAborted();
      const done = await told(work(operation));
      changed();
      return done;
    },
    open: async ({ id }) => open(id),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        watcher?.close();
        watcher = undefined;
        watched = '';
      };
    },
  };
}
