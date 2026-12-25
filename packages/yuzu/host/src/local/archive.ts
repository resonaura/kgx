/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createReadStream, createWriteStream } from 'node:fs';
import { chmod, lstat, mkdir, open, readdir, readlink, symlink, utimes } from 'node:fs/promises';
import { finished } from 'node:stream/promises';
import {
  unpack,
  writeZip,
  type ArchiveEntry,
  type Packed,
  type UnpackOptions,
} from '../archive/index.js';
import { join, nameOf } from '../disk/path.js';

/** Everything at and below the paths, each folder before what is in it. */
async function* walk(paths: readonly string[]): AsyncGenerator<Packed> {
  const visit = async function* (at: string, path: readonly string[]): AsyncGenerator<Packed> {
    const own = await lstat(at);
    const about = { path, modified: own.mtimeMs, mode: own.mode & 0o777 };
    if (own.isDirectory()) {
      yield { ...about, kind: 'folder', size: 0, bytes: () => [] };
      for (const name of (await readdir(at)).toSorted())
        yield* visit(join(at, name), [...path, name]);
    } else if (own.isSymbolicLink()) {
      const target = new TextEncoder().encode(await readlink(at));
      yield { ...about, kind: 'link', size: target.length, bytes: () => [target] };
    } else if (own.isFile()) {
      yield { ...about, kind: 'file', size: own.size, bytes: () => createReadStream(at) };
    }
  };
  for (const path of paths) yield* visit(path, [nameOf(path)]);
}

/** Packs the things at `paths` into a new file. */
export async function pack(paths: readonly string[], to: string): Promise<void> {
  const file = await open(to, 'wx');
  try {
    await writeZip(walk(paths), async (bytes) => {
      await file.writeFile(bytes);
    });
    await file.sync();
  } finally {
    await file.close();
  }
}

/** Unpacks an archive into a folder that nobody sees yet. */
export async function unpackInto(
  archive: string,
  folder: string,
  options?: UnpackOptions,
): Promise<void> {
  const file = await open(archive, 'r');
  const at = ({ path }: ArchiveEntry): string => path.reduce(join, folder);
  const above = async ({ path }: ArchiveEntry): Promise<void> => {
    await mkdir(path.slice(0, -1).reduce(join, folder), { recursive: true });
  };
  try {
    const { size } = await file.stat();
    await unpack(
      {
        size,
        read: async (from, length) => {
          const buffer = new Uint8Array(length);
          const { bytesRead } = await file.read(buffer, 0, length, from);
          return buffer.subarray(0, bytesRead);
        },
      },
      {
        folder: async (entry) => {
          await mkdir(at(entry), { recursive: true });
        },
        file: async (entry, bytes) => {
          await above(entry);
          const out = createWriteStream(at(entry), { flags: 'wx' });
          const done = finished(out);
          // It is awaited below, and a fault may come before that.
          done.catch(() => undefined);
          try {
            for await (const chunk of bytes) {
              if (!out.write(chunk)) {
                await Promise.race([new Promise((resolve) => out.once('drain', resolve)), done]);
              }
            }
          } finally {
            out.end();
          }
          await done;
          // Whoever unpacks it can always read and change it.
          if (entry.mode !== undefined) await chmod(at(entry), entry.mode | 0o600);
          if (entry.modified > 0) {
            const time = new Date(entry.modified);
            await utimes(at(entry), time, time);
          }
        },
        link: async (entry, target) => {
          await above(entry);
          await symlink(target, at(entry));
        },
      },
      options,
    );
  } finally {
    await file.close();
  }
}
