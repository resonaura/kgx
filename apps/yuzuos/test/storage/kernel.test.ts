/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { link, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readKernel, readMountInfo } from '../../src/services/storage/kernel.js';
import { usageOf } from '../../src/services/storage/usage.js';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'kernel-'));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

async function computer(
  mounts: readonly string[],
  slaves: Readonly<Record<string, readonly string[]>>,
  pools: readonly (readonly string[])[] = [],
) {
  const proc = join(folder, 'proc');
  const sys = join(folder, 'sys');
  await mkdir(join(proc, 'self'), { recursive: true });
  await writeFile(join(proc, 'self/mountinfo'), mounts.join('\n'));
  await writeFile(
    join(proc, 'swaps'),
    'Filename Type Size Used Priority\n/dev/sdz9 partition 1 0 -2\n',
  );
  for (const [name, own] of Object.entries(slaves)) {
    await mkdir(join(sys, 'class/block', name, 'slaves'), { recursive: true });
    for (const one of own) await symlink('/nowhere', join(sys, 'class/block', name, 'slaves', one));
  }
  for (const [nth, devices] of pools.entries()) {
    await mkdir(join(sys, 'fs/btrfs', String(nth), 'devices'), { recursive: true });
    for (const one of devices)
      await symlink('/nowhere', join(sys, 'fs/btrfs', String(nth), 'devices', one));
  }
  return readKernel({ proc, sys });
}

it('reads where files are open, with spaces and subvolumes', () => {
  const [one] = readMountInfo(
    '36 35 0:31 /home /mnt/My\\040Disk ro,relatime shared:1 - btrfs /dev/sda2 rw,subvolid=256,subvol=/home',
  );
  expect(one).toEqual({
    path: '/mnt/My Disk',
    root: '/home',
    type: 'btrfs',
    source: '/dev/sda2',
    subvolume: '/home',
    readOnly: true,
  });
});

it('counts all that the system lies on: the lock, the volume group, each disk of a pool, memory', async () => {
  const { system, sure, under } = await computer(
    [
      '1 0 0:1 / / rw - btrfs /dev/dm-1 rw,subvol=/',
      '2 1 8:1 / /boot/efi rw - vfat /dev/sda1 rw',
      '3 1 0:5 / /run rw - tmpfs tmpfs rw',
      '4 1 8:17 / /run/media/ann/STICK rw - exfat /dev/sdb1 rw',
      '5 1 8:33 / /mnt/data rw - ext4 /dev/sdc1 rw',
    ],
    { 'dm-0': ['sda2'], 'dm-1': ['dm-0'], sda1: [], sda2: [], sdb1: [], sdc1: [], sdd1: [] },
    [['dm-1', 'sdd1']],
  );
  expect([...system].sort()).toEqual(['dm-0', 'dm-1', 'sda1', 'sda2', 'sdd1', 'sdz9']);
  expect(sure).toBe(true);
  expect([...under('dm-1')]).toEqual(['dm-0', 'sda2']);
});

it('is not sure where no device is behind the root', async () => {
  expect((await computer(['1 0 0:1 / / rw - zfs rpool/ROOT rw'], {})).sure).toBe(false);
});

it('counts the room of files once, by their folders, and gives the rest to the system', async () => {
  const home = join(folder, 'home');
  const places = {
    home,
    documents: join(home, 'Documents'),
    downloads: join(home, 'Downloads'),
    music: join(home, 'Music'),
    pictures: join(home, 'Pictures'),
    videos: join(home, 'Videos'),
    trash: join(home, '.local/share/Trash'),
  };
  for (const one of Object.values(places)) await mkdir(one, { recursive: true });
  const data = Buffer.alloc(64 * 1024, 1);
  await writeFile(join(places.downloads, 'photo.png'), data);
  await writeFile(join(places.trash, 'old.txt'), data);
  await writeFile(join(home, 'song.flac'), data);
  await link(join(home, 'song.flac'), join(home, 'again.flac'));
  await symlink(places.downloads, join(home, 'link'));
  const volume = {
    id: 'v',
    name: 'v',
    device: '',
    format: 'ext4',
    bytes: 10e6,
    path: '/',
    system: true,
    used: 5e6,
  };
  const { uses, complete } = await usageOf(volume, places, new AbortController().signal);
  const of = (use: string): number => uses.find((one) => one.use === use)?.bytes ?? 0;
  expect(complete).toBe(true);
  for (const use of ['downloads', 'trash', 'music']) {
    expect(of(use)).toBeGreaterThanOrEqual(data.length);
    expect(of(use)).toBeLessThan(data.length * 2);
  }
  expect(uses.reduce((sum, { bytes }) => sum + bytes, 0)).toBe(5e6);
});
