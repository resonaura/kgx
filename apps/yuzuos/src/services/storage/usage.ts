/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Stats } from 'node:fs';
import { lstat, opendir } from 'node:fs/promises';
import { join } from 'node:path';
import type { StorageReport, StorageUse, StorageVolume } from '@kgx/desktop';
import { useOf, type OwnPlaces } from '@kgx/yuzu-files';

const LONGEST_MS = 20_000;
/** So many files are asked about at once. */
const TOGETHER = 32;
/** A block of a file, whatever the file system says. */
const BLOCK = 512;

const inside = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(folder === '/' ? '/' : `${folder}/`);

/**
 * What takes the room of a volume: the room that files have on the disk, not their length. Links are
 * not followed, a file with several names counts once, and other disks that are open in it are not
 * looked into. Where there is no time for all of it, the report says so.
 */
export async function usageOf(
  volume: StorageVolume,
  places: OwnPlaces & { readonly home: string; readonly trash: string },
  signal: AbortSignal,
  longest = LONGEST_MS,
): Promise<StorageReport> {
  const { path: root, used } = volume;
  if (root === undefined) throw new Error('This disk is not open.');
  const own = volume.system === true;
  const uses = new Map<StorageUse, number>();
  const count = (use: StorageUse, bytes: number): void => {
    if (bytes > 0) uses.set(use, (uses.get(use) ?? 0) + bytes);
  };
  const start = own ? places.home : root;
  let complete = true;
  // The home of the person can be on another volume, and then all here is of the system.
  if (!own || inside(places.home, root)) {
    const { dev } = await lstat(start);
    const until = performance.now() + longest;
    const seen = new Set<number>();
    const folders = [start];
    const look = async (path: string): Promise<void> => {
      const about: Stats | undefined = await lstat(path).catch(() => undefined);
      if (!about) complete = false;
      if (!about || about.dev !== dev) return;
      if (about.isDirectory()) return void folders.push(path);
      if (about.nlink > 1) {
        if (seen.has(about.ino)) return;
        seen.add(about.ino);
      }
      const use = inside(path, places.trash) ? 'trash' : useOf(places, path, own);
      count(use, about.blocks * BLOCK);
    };
    for (let folder = folders.pop(); folder !== undefined; folder = folders.pop()) {
      signal.throwIfAborted();
      if (performance.now() > until) {
        complete = false;
        break;
      }
      let batch: string[] = [];
      try {
        for await (const { name } of await opendir(folder)) {
          batch.push(join(folder, name));
          if (batch.length < TOGETHER) continue;
          await Promise.all(batch.map(look));
          batch = [];
        }
      } catch {
        // Another person's folder. Its room is among what nobody could tell of.
        complete = false;
      }
      await Promise.all(batch.map(look));
    }
  }
  const known = [...uses.values()].reduce((sum, bytes) => sum + bytes, 0);
  if (used !== undefined) count(own ? 'system' : 'other', used - known);
  return {
    uses: [...uses].map(([use, bytes]) => ({ use, bytes })).sort((a, b) => b.bytes - a.bytes),
    complete,
  };
}
