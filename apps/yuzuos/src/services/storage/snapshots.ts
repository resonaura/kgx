/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Snapshot, StorageDisk } from '@kgx/desktop';
import { fields, number } from '../bus.js';
import type { Blocks } from './blocks.js';
import type { Kernel } from './kernel.js';
import { FACE, pathOf, type Place } from './topology.js';

const FOLDER = '.snapshots';
const path = (value: string): readonly number[] => [...Buffer.from(`${value}\0`)];

/** The snapshots of a Btrfs, which the service tells of only with its module for it. */
export async function snapshotsOf(
  blocks: Blocks,
  { block, clear }: Place,
  at: string,
  subvolume: string,
): Promise<readonly Snapshot[]> {
  const [found] = await blocks.call(clear ?? block, 'Filesystem.BTRFS.GetSubvolumes', 'b', [true]);
  if (!Array.isArray(found)) return [];
  const own = subvolume === '/' ? '' : `${subvolume.replace(/^\//, '')}/`;
  return Promise.all(
    found.map(async (one: unknown): Promise<Snapshot> => {
      const [id, , bytes] = Array.isArray(one) ? one : [];
      const name = typeof bytes === 'string' ? bytes : pathOf(bytes);
      // Only what lies in the subvolume that is open can be reached.
      const there = name.startsWith(own) ? join(at, name.slice(own.length)) : undefined;
      const about = there === undefined ? undefined : await stat(there).catch(() => undefined);
      return {
        id: String(number(id)),
        name: name.split('/').at(-1) ?? name,
        ...(about && about.birthtimeMs > 0 ? { made: about.birthtimeMs } : {}),
        ...(there === undefined ? {} : { path: there }),
      };
    }),
  );
}

/** Adds the snapshots to each volume that can have some. */
export function withSnapshots(
  disks: readonly StorageDisk[],
  places: ReadonlyMap<string, Place>,
  objects: Readonly<Record<string, unknown>>,
  kernel: Kernel,
  blocks: Blocks,
): Promise<readonly StorageDisk[]> {
  return Promise.all(
    disks.map(async (disk) => ({
      ...disk,
      parts: await Promise.all(
        disk.parts.map(async (part) => ({
          ...part,
          volumes: await Promise.all(
            part.volumes.map(async (volume) => {
              const place = places.get(volume.id);
              const own = place && fields(objects[place.clear ?? place.block]);
              if (!place || !own?.[`${FACE}.Filesystem.BTRFS`] || volume.path === undefined)
                return volume;
              const mount = kernel.mounts.findLast((one) => one.path === volume.path);
              const snapshots = await snapshotsOf(
                blocks,
                place,
                volume.path,
                mount?.subvolume ?? '/',
              ).catch(() => undefined);
              return snapshots ? { ...volume, snapshots } : volume;
            }),
          ),
        })),
      ),
    })),
  );
}

export async function takeSnapshot(
  blocks: Blocks,
  { block, clear }: Place,
  at: string,
  name: string,
): Promise<void> {
  const plain = name.trim().replaceAll('/', '-');
  if (plain === '' || plain === '.' || plain === '..')
    throw new Error('This format cannot have such a name.');
  // Tools for snapshots keep them there. Where there is no such folder, they lie beside the files.
  const kept = await stat(join(at, FOLDER)).then(
    (about) => about.isDirectory(),
    () => false,
  );
  await blocks.call(clear ?? block, 'Filesystem.BTRFS.CreateSnapshot', 'ayayb', [
    path('.'),
    path(kept ? `${FOLDER}/${plain}` : `${FOLDER}-${plain}`),
    true,
  ]);
}

export async function dropSnapshots(
  blocks: Blocks,
  { block, clear }: Place,
  at: string,
  gone: readonly Snapshot[],
): Promise<void> {
  for (const { path: full } of gone) {
    if (full === undefined || !full.startsWith(at))
      throw new Error('This snapshot cannot be reached from here.');
    const inside = full.slice(at.length).replace(/^\//, '');
    await blocks.call(clear ?? block, 'Filesystem.BTRFS.DeleteSubvolume', 'ay', [path(inside)]);
  }
}
