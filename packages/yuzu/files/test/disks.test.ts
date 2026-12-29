/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort, StorageWatch } from '@kgx/desktop';
import { createMemorySystem } from '@kgx/yuzu-host/memory';
import { describe, expect, it } from 'vitest';
import { createPageDisks, type DiskSeed } from '../src/index.js';

const HOME = '/home/yuzu';
const GB = 1_000_000_000;
const DISKS: readonly DiskSeed[] = [
  {
    id: 'stick',
    name: 'Stick',
    bus: 'usb',
    bytes: 32 * GB,
    volumes: [
      { id: 'photos', name: 'Photos', format: 'btrfs', bytes: 16 * GB, folder: '/media/Photos' },
      {
        id: 'secret',
        name: 'Secret',
        format: 'ext4',
        bytes: 16 * GB,
        folder: '/media/Secret',
        password: 'open sesame',
      },
    ],
  },
];
const watch = (): StorageWatch & { readonly lines: string[] } => {
  const lines: string[] = [];
  return {
    lines,
    signal: new AbortController().signal,
    tell: ({ text }) => {
      if (text !== '') lines.push(typeof text === 'string' ? text : text.text);
    },
  };
};

async function open(store?: StorePort) {
  const { fs } = createMemorySystem({
    image: {
      version: 1,
      time: 0,
      entries: [
        { path: `${HOME}/Documents/plan.txt`, data: 'plan' },
        { path: '/media/Photos', protected: true },
        { path: '/media/Photos/a.jpg', data: '12345' },
        { path: '/media/Photos/trip/b.jpg', data: '123' },
        { path: '/media/Secret/c.txt', data: 'hidden' },
      ],
    },
    home: HOME,
    platform: { os: 'web', engine: 'web' },
    apps: [],
    launch: () => undefined,
  }).host('files');
  let kept: string | null = null;
  const own = store ?? { load: () => kept, save: (text: string) => void (kept = text) };
  const made = await createPageDisks(fs, {
    disks: DISKS,
    servers: [],
    store: own,
    name: 'YuzuOS',
    estimate: () => Promise.resolve({ usage: 2 * GB, quota: 10 * GB }),
    now: () => 1000,
  });
  const volume = (name: string) =>
    made.storage
      .state()
      .disks.flatMap(({ parts }) => parts.flatMap(({ volumes }) => volumes))
      .find((one) => one.name === name);
  return { ...made, fs, store: own, volume };
}

describe('the disks of the page', () => {
  it('tell the true room of the browser and of the files', async () => {
    const { volume, storage, volumes, stop } = await open();
    expect(volume('YuzuOS')).toMatchObject({ system: true, used: 2 * GB, free: 8 * GB });
    expect(volume('Photos')).toMatchObject({ used: 8, path: '/media/Photos', snapshots: [] });
    expect(volume('Secret')).toMatchObject({ locked: true, encrypted: true });
    expect(volume('Secret')?.used).toBeUndefined();
    expect(volumes.state().map(({ id, path }) => [id, path])).toEqual([
      ['photos', '/media/Photos'],
      ['secret', undefined],
    ]);
    const report = await storage.report?.('photos', new AbortController().signal);
    expect(report).toEqual({ uses: [{ use: 'pictures', bytes: 8 }], complete: true });
    stop();
  });

  it('open with their password only, and keep nothing of it', async () => {
    const { storage, volumes, store, stop } = await open();
    await expect(storage.mount('secret')).rejects.toThrow('only with a password');
    await expect(storage.mount('secret', 'sesame')).rejects.toThrow('not the password');
    expect(await volumes.mount('secret', 'open sesame')).toBe('/media/Secret');
    expect(store.load()).not.toContain('sesame');
    stop();
  });

  it('are erased for real, but never that of the system', async () => {
    const { storage, fs, volume, stop } = await open();
    const wish = { name: 'Fresh', format: 'exfat' } as const;
    await expect(storage.erase?.('page-system', wish, watch())).rejects.toThrow('runs from');
    await expect(storage.erase?.('page', wish, watch())).rejects.toThrow('runs from');
    await storage.erase?.('photos', wish, watch());
    expect(volume('Fresh')).toMatchObject({ format: 'exfat', used: 0, path: '/media/Fresh' });
    expect(await fs.stat('/media/Photos/a.jpg')).toBeNull();
    expect(volume('Secret')).toBeDefined();
    stop();
  });

  it('are parted anew, and the parts that stay keep their files', async () => {
    const { storage, fs, volume, stop } = await open();
    const stays = { id: 'photos-part', name: 'Photos', format: 'btrfs' } as const;
    await expect(
      storage.partition?.('disk-stick', [{ ...stays, start: 0, bytes: 40 * GB }], watch()),
    ).rejects.toThrow('larger than the disk');
    await storage.partition?.(
      'disk-stick',
      [
        { ...stays, start: 0, bytes: 8 * GB },
        { name: 'New', format: 'ext4', start: 8 * GB, bytes: 4 * GB },
        { name: 'New', format: 'ext4', start: 12 * GB, bytes: 4 * GB },
      ],
      watch(),
    );
    expect(await fs.readText('/media/Photos/a.jpg')).toBe('12345');
    expect(volume('Photos')?.bytes).toBe(8 * GB);
    expect(volume('Secret')).toBeUndefined();
    const paths = storage
      .state()
      .disks.flatMap(({ parts }) => parts.flatMap(({ volumes }) => volumes.map((v) => v.path)));
    expect(paths).toEqual(['/', '/media/Photos', '/media/New', '/media/New 2']);
    expect(await fs.list('/media/New')).toEqual([]);
    stop();
  });

  it('keep snapshots, and give their files back', async () => {
    const { storage, fs, volume, stop } = await open();
    await storage.createSnapshot?.('photos', 'Before');
    await fs.remove('/media/Photos/a.jpg');
    await storage.refresh();
    const [snapshot] = volume('Photos')?.snapshots ?? [];
    expect(snapshot).toMatchObject({ name: 'Before', made: 1000, size: 8 });
    expect(await fs.readText(`${snapshot?.path}/a.jpg`)).toBe('12345');
    await storage.removeSnapshots?.('photos', [snapshot?.id ?? '']);
    expect(volume('Photos')?.snapshots).toEqual([]);
    stop();
  });

  it('are packed into images that open again, also hidden ones', async () => {
    const { storage, fs, volume, volumes, stop } = await open();
    const path = `${HOME}/Documents/Trip.img`;
    const wish = { name: 'Trip', format: 'btrfs', bytes: GB, path, password: 'pw' } as const;
    await storage.createImage?.({ ...wish, from: '/media/Photos' }, watch());
    expect(await fs.readText('/media/Trip/trip/b.jpg')).toBe('123');
    await fs.write('/media/Trip/later.txt', 'more');
    const image = storage.state().disks.find(({ file }) => file === path);
    await volumes.eject(image?.parts[0]?.volumes[0]?.id ?? '');
    expect(volume('Trip')).toBeUndefined();
    expect(await fs.stat('/media/Trip')).toBeNull();
    expect(await fs.readText(path)).not.toContain('12345');
    await expect(storage.openImage?.(path, 'no')).rejects.toThrow('not the password');
    await storage.openImage?.(path, 'pw');
    expect(await fs.readText('/media/Trip/later.txt')).toBe('more');
    await expect(storage.openImage?.(`${HOME}/Documents/plan.txt`)).rejects.toThrow('not a disk');
    stop();
  });

  it('are checked file by file, restored, and remembered', async () => {
    const { storage, fs, store, volume, stop } = await open();
    const seen = watch();
    expect(await storage.check('photos', seen)).toBe(true);
    expect(seen.lines).toEqual(['Checking the files of “{name}”', 'Files that were read: {count}']);
    await storage.mount('secret', 'open sesame');
    await storage.restore?.('photos', 'secret', watch());
    expect(await fs.readText('/media/Secret/trip/b.jpg')).toBe('123');
    expect(await fs.stat('/media/Secret/c.txt')).toBeNull();
    await storage.eject('disk-stick');
    expect(volume('Photos')?.path).toBeUndefined();
    stop();
    const again = await open(store);
    expect(again.volume('Photos')?.path).toBeUndefined();
    again.stop();
  });
});
