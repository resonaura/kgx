/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { constants } from 'node:fs';
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  open,
  readdir,
  readlink,
  rm,
  symlink,
  utimes,
} from 'node:fs/promises';
import { join } from '../disk/path.js';
import { FsError, type FsWatch } from '../port/fs.js';

/** A larger file goes in parts, so that a person can stop it in the middle. */
const PART = 4 * 1024 * 1024;

async function sizeOf(path: string): Promise<number> {
  const own = await lstat(path);
  if (!own.isDirectory()) return own.isFile() ? own.size : 0;
  let size = 0;
  for (const name of await readdir(path)) size += await sizeOf(join(path, name));
  return size;
}

/** Copies a file, a link or a folder with all in it to `to`, where nothing is yet. */
export async function copyTree(from: string, to: string, watch: FsWatch = {}): Promise<void> {
  const { stop, onProgress } = watch;
  const total = onProgress ? await sizeOf(from) : 0;
  let done = 0;
  const go = (path: string): void => {
    if (stop?.aborted === true) throw new FsError('stopped', path, 'This was stopped.');
  };
  const add = (bytes: number): void => {
    done += bytes;
    onProgress?.(done, Math.max(done, total));
  };

  const inParts = async (path: string, goal: string): Promise<void> => {
    const source = await open(path, 'r');
    try {
      const target = await open(goal, 'wx');
      try {
        const part = new Uint8Array(PART);
        for (;;) {
          go(path);
          const { bytesRead } = await source.read(part, 0, PART, null);
          if (bytesRead === 0) break;
          for (let at = 0; at < bytesRead;)
            at += (await target.write(part, at, bytesRead - at, null)).bytesWritten;
          add(bytesRead);
        }
        // Only then is it on a disk that is taken out next.
        await target.sync();
      } finally {
        await target.close();
      }
    } finally {
      await source.close();
    }
  };

  const file = async (path: string, goal: string, size: number): Promise<void> => {
    if (size > PART && (stop || onProgress)) {
      try {
        // Some disks give a file a second name for the same parts, at once and for nothing.
        await copyFile(path, goal, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE_FORCE);
      } catch {
        await rm(goal, { force: true });
        return inParts(path, goal);
      }
    } else await copyFile(path, goal, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
    add(size);
  };

  const copy = async (path: string, goal: string): Promise<void> => {
    go(path);
    const own = await lstat(path);
    if (own.isSymbolicLink()) return symlink(await readlink(path), goal);
    if (own.isDirectory()) {
      await mkdir(goal, { mode: 0o700 });
      for (const name of await readdir(path)) await copy(join(path, name), join(goal, name));
    } else if (own.isFile()) await file(path, goal, own.size);
    else throw new FsError('failed', path, 'This is no file, and cannot be copied.');
    await utimes(goal, own.atime, own.mtime);
    await chmod(goal, own.mode & 0o7777);
  };
  await copy(from, to);
}
