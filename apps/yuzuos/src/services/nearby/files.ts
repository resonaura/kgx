/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { NearbyError, type OutFile } from './way.js';

const MANY = 20_000;

/** What goes out: the files, and the folders with all that is in them. Links are not followed. */
export async function gather(
  paths: readonly string[],
  typeOf: (path: string) => Promise<string>,
): Promise<readonly OutFile[]> {
  const found: OutFile[] = [];
  const add = async (path: string, name: string): Promise<void> => {
    if (found.length >= MANY) throw new NearbyError('There are too many files at once.');
    const facts = await stat(path);
    if (facts.isDirectory()) {
      found.push({
        name,
        folder: true,
        size: 0,
        type: 'inode/directory',
        path,
        read: async function* () {},
      });
      for (const entry of await readdir(path, { withFileTypes: true }))
        if (entry.isDirectory() || entry.isFile())
          await add(join(path, entry.name), `${name}/${entry.name}`);
    } else if (facts.isFile())
      found.push({
        name,
        folder: false,
        size: facts.size,
        type: await typeOf(path),
        path,
        read: () => createReadStream(path, { highWaterMark: 256 * 1024 }),
      });
  };
  for (const path of paths) await add(path, basename(path));
  if (!found.some(({ folder }) => !folder)) throw new NearbyError('There are no files in it.');
  return found;
}
