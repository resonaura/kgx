/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomBytes } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { link, lstat, mkdir, rename, rm, unlink } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { NearbyError } from './way.js';

const there = (path: string): Promise<boolean> =>
  lstat(path).then(
    () => true,
    () => false,
  );

/** A name that nothing has yet: `photo.png`, `photo 2.png`, … */
async function freeIn(folder: string, name: string): Promise<string> {
  const end = extname(name);
  const stem = name.slice(0, name.length - end.length);
  for (let count = 1; count < 10_000; count += 1) {
    const path = join(folder, count === 1 ? name : `${stem} ${count}${end}`);
    if (!(await there(path))) return path;
  }
  throw new NearbyError('There are too many files with this name.');
}

/** Gives a whole file its name. A link fails where another has taken the name meanwhile. */
async function place(part: string, folder: string, name: string): Promise<string> {
  for (;;) {
    const free = await freeIn(folder, name);
    try {
      await link(part, free);
      await unlink(part);
      return free;
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'EEXIST') continue;
      // Some disks know no links.
      await rename(part, free);
      return free;
    }
  }
}

export interface Saver {
  readonly file: (
    path: readonly string[],
    bytes: AsyncIterable<Uint8Array>,
    limit?: number,
  ) => Promise<void>;
  readonly folder: (path: readonly string[]) => Promise<void>;
  /** What lies in the folder now, by the names it got there. */
  readonly saved: () => readonly string[];
  /** Takes away what was not finished. */
  readonly drop: () => Promise<void>;
}

/**
 * Puts what comes into a folder. Nothing that is there is ever replaced, and a file has its name
 * only when it is whole.
 */
export function openSaver(folder: string, moved: (bytes: number) => void): Saver {
  /** The first part of each path, as it is called here. */
  const roots = new Map<string, string>();
  const open = new Set<string>();
  let total = 0;
  const rootOf = async (name: string): Promise<string> => {
    const known = roots.get(name);
    if (known !== undefined) return known;
    await mkdir(folder, { recursive: true });
    const path = await freeIn(folder, name);
    await mkdir(path);
    roots.set(name, path);
    return path;
  };
  return {
    saved: () => [...roots.values()],
    folder: async ([first = '', ...rest]) => {
      await mkdir(join(await rootOf(first), ...rest), { recursive: true });
    },
    file: async (path, bytes, limit) => {
      const [first = '', ...rest] = path;
      const inside = rest.length > 0 ? join(await rootOf(first), ...rest) : undefined;
      const target = inside === undefined ? folder : dirname(inside);
      await mkdir(target, { recursive: true });
      const part = join(target, `.${randomBytes(6).toString('hex')}.part`);
      open.add(part);
      let size = 0;
      const counted = async function* () {
        for await (const piece of bytes) {
          size += piece.length;
          total += piece.length;
          if (limit !== undefined && size > limit)
            throw new NearbyError('More came than was told.');
          moved(total);
          yield piece;
        }
        if (limit !== undefined && size < limit) throw new NearbyError('It ended in the middle.');
      };
      try {
        await pipeline(Readable.from(counted()), createWriteStream(part, { flags: 'wx' }));
        if (inside === undefined) {
          const free = await place(part, folder, first);
          roots.set(`${first}\0${roots.size}`, free);
        } else await rename(part, inside);
        open.delete(part);
      } catch (error) {
        await rm(part, { force: true });
        open.delete(part);
        throw error;
      }
    },
    drop: async () => {
      for (const part of open) await rm(part, { force: true });
      open.clear();
    },
  };
}
