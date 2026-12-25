/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Program } from '../program.js';
import { orNothing } from './folders.js';

/** Words by names in a file that is never seen half written. */
export class Keep {
  private known: Promise<Map<string, string>> | undefined;
  private last: Promise<void> = Promise.resolve();

  constructor(private readonly file: string) {}

  async get(key: string): Promise<string | undefined> {
    return (await this.all()).get(key);
  }

  async set(key: string, value: string): Promise<void> {
    const all = await this.all();
    all.set(key, value);
    const next = this.last
      .catch(() => undefined)
      .then(async () => {
        await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
        await writeFile(`${this.file}.new`, JSON.stringify(Object.fromEntries(all)), {
          mode: 0o600,
        });
        await rename(`${this.file}.new`, this.file);
      });
    this.last = next;
    await next;
  }

  private all(): Promise<Map<string, string>> {
    this.known ??= orNothing(readFile(this.file, 'utf8')).then((text) => {
      const all = new Map<string, string>();
      let read: unknown;
      try {
        read = JSON.parse(text ?? '{}');
      } catch {
        // What cannot be read is written anew: sizes are counted again, and the person asked again.
        return all;
      }
      if (typeof read !== 'object' || read === null) return all;
      for (const [key, value] of Object.entries(read))
        if (typeof value === 'string') all.set(key, value);
      return all;
    });
    return this.known;
  }
}

/** What the person allowed: another program at the same place has to be allowed anew. */
export async function printOf({ path, manifest }: Program): Promise<string> {
  if (manifest) {
    const hash = createHash('sha256');
    for (const file of ['Yuzu.toml', manifest.main])
      hash.update(await readFile(join(path, 'Contents/Resources', file)));
    return hash.digest('hex');
  }
  // An image is too large to be read whole at each start.
  const { size, mtimeMs, ino } = await stat(path);
  return [size, mtimeMs, ino].join(' ');
}

/** What a folder holds, in bytes. */
export async function sizeOf(path: string): Promise<number> {
  const about = await orNothing(lstat(path));
  if (!about) return 0;
  if (!about.isDirectory()) return about.size;
  let sum = 0;
  for (const name of (await orNothing(readdir(path))) ?? []) sum += await sizeOf(join(path, name));
  return sum;
}
