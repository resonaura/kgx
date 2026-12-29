/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { findStorage, whyNot, type StorageDisk, type StoragePart } from '../../src/core/storage.js';
import { piecesOf } from '../../src/programs/disk/plan/bar.js';
import {
  add,
  deedsOf,
  freeIn,
  isSame,
  LEAST,
  moveBorder,
  nameFits,
  planOf,
  remove,
  resize,
} from '../../src/programs/disk/plan/parts.js';

const GB = 1_000_000_000;
const part = (
  id: string,
  gb: number,
  used: number,
  more: Partial<StoragePart> = {},
): StoragePart => ({
  id,
  device: `/dev/sda${id}`,
  name: id,
  bytes: gb * GB,
  format: 'ext4',
  volumes: [
    {
      id: `${id}-volume`,
      name: id,
      device: `/dev/sda${id}`,
      format: 'ext4',
      bytes: gb * GB,
      used: used * GB,
      free: (gb - used) * GB,
    },
  ],
  ...more,
});
const disk = (parts: readonly StoragePart[], more: Partial<StorageDisk> = {}): StorageDisk => ({
  id: 'disk',
  name: 'Stick',
  device: '/dev/sda',
  bus: 'usb',
  place: 'external',
  bytes: 100 * GB,
  scheme: 'gpt',
  ejectable: true,
  health: { state: 'unsupported' },
  parts,
  ...more,
});

describe('a plan of parts', () => {
  const start = disk([part('a', 60, 20), part('b', 40, 5)]);

  it('is the disk as it is until something is changed', () => {
    const plan = planOf(start);
    expect(isSame(start, plan)).toBe(true);
    expect(freeIn(plan)).toBe(0);
  });

  it('makes a part smaller as far as its files allow, and frees the rest', () => {
    const small = moveBorder(planOf(start), 0, -90 * GB);
    expect(small.slices.map(({ bytes, gap }) => [bytes / GB, gap / GB])).toEqual([
      [22, 38],
      [40, 0],
    ]);
    expect(deedsOf(start, small).resized.map(({ id }) => id)).toEqual(['a']);
    // The files of the next one would have to be moved, so it does not give way.
    expect(moveBorder(planOf(start), 0, 5 * GB)).toEqual(planOf(start));
    expect(moveBorder(small, 0, 90 * GB).slices).toEqual(planOf(start).slices);
  });

  it('shares a border with a new part, both ways', () => {
    const plan = add(remove(planOf(start), 'b'), 'a', 'New');
    if (!plan) throw new Error('There is room for a part.');
    expect(plan.slices.map(({ start: from, bytes }) => [from / GB, bytes / GB])).toEqual([
      [0, 60],
      [60, 40],
    ]);
    const less = moveBorder(plan, 0, -10 * GB);
    expect(less.slices.map(({ start: from, bytes }) => [from / GB, bytes / GB])).toEqual([
      [0, 50],
      [50, 50],
    ]);
    expect(moveBorder(less, 0, 90 * GB).slices[1]?.bytes).toBe(LEAST);
  });

  it('splits the chosen part for a new one, and gives it what is free', () => {
    const plan = add(planOf(start), 'a', 'New');
    expect(plan?.slices.map(({ name, bytes }) => [name, bytes / GB])).toEqual([
      ['a', 30],
      ['New', 30],
      ['b', 40],
    ]);
    const free = add(remove(planOf(start), 'a'), 'b', 'New');
    expect(free?.slices.map(({ name, start: from }) => [name, from / GB])).toEqual([
      ['New', 0],
      ['b', 60],
    ]);
    expect(deedsOf(start, free ?? planOf(start)).lost.map(({ id }) => id)).toEqual(['a']);
  });

  it('knows what is free before and between the parts', () => {
    const plan = planOf(
      disk([part('b', 40, 5, { start: 55 * GB }), part('a', 40, 5, { start: 5 * GB })]),
    );
    expect(plan.lead / GB).toBe(5);
    expect(plan.slices.map(({ key, gap }) => [key, gap / GB])).toEqual([
      ['a', 10],
      ['b', 5],
    ]);
    expect(planOf(disk([])).lead / GB).toBe(100);
  });

  it('leaves alone what it cannot resize, and what is full', () => {
    const odd = disk([part('a', 60, 20, { format: 'ntfs' }), part('b', 40, 39)]);
    const plan = planOf(odd);
    expect(moveBorder(plan, 0, -5 * GB)).toEqual(plan);
    expect(resize(plan, 'a', GB)).toEqual(plan);
    expect(add(plan, 'a', 'New')).toBeUndefined();
    expect(add(plan, 'b', 'New')).toBeUndefined();
  });

  it('never makes more than there is, or less than a format needs', () => {
    const plan = add(remove(planOf(start), 'b'), 'a', 'New');
    if (!plan) throw new Error('There is room for a part.');
    expect(freeIn(resize(plan, 'new-1', 900 * GB))).toBe(0);
    expect(resize(plan, 'new-1', 1).slices[1]?.bytes).toBe(LEAST);
  });

  it('knows the names that a format can have', () => {
    expect(nameFits('Photos', 'vfat')).toBe(true);
    expect(nameFits('Фото', 'vfat')).toBe(false);
    expect(nameFits('Фото', 'ext4')).toBe(true);
    expect(nameFits('A name that is much too long', 'ext4')).toBe(false);
    expect(nameFits(' ', 'btrfs')).toBe(false);
  });
});

describe('what may be done to a disk', () => {
  const root = part('root', 60, 20);
  const own = disk(
    [
      part('boot', 1, 0, { inner: true }),
      { ...root, volumes: root.volumes.map((one) => ({ ...one, system: true, path: '/' })) },
      part('data', 30, 1),
    ],
    { place: 'internal', ejectable: false },
  );
  const at = (id: string) => {
    const found = findStorage({ disks: [own] }, id);
    if (!found) throw new Error(id);
    return found;
  };

  it('never erases the disk that the system runs from, nor what starts it', () => {
    for (const id of ['disk', 'root', 'root-volume', 'boot'])
      expect(whyNot(at(id), 'erase'), id).toBeDefined();
    expect(whyNot(at('data-volume'), 'erase')).toBeUndefined();
    expect(whyNot(at('data-volume'), 'partition')).toBeDefined();
    expect(whyNot(at('root-volume'), 'unmount')).toBeDefined();
    expect(whyNot(at('data-volume'), 'unmount')).toBeUndefined();
  });

  it('shows what takes the room, all of it together', () => {
    const sum = (id: string): number =>
      piecesOf(at(id)).reduce((all, { bytes }) => all + bytes, 0) / GB;
    expect(sum('disk')).toBe(100);
    expect(sum('root')).toBe(60);
    expect(sum('data-volume')).toBe(30);
  });
});
