/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PartWish, StorageNote } from '@kgx/desktop';
import { Variant } from '@kgx/platform-desktop';
import { fields } from '../../src/services/bus.js';
import type { Kernel } from '../../src/services/storage/kernel.js';
import { openStorage } from '../../src/services/storage/manager.js';
import { FACE, topologyOf } from '../../src/services/storage/topology.js';
import { at, blockOf, fakeDisks, GB, kernelOf, MIB, mount, type Seed } from './udisks.js';

const plainOf = (seeds: readonly Seed[]) =>
  Object.fromEntries(
    seeds.map((seed) => [
      at(seed.name),
      Object.fromEntries(
        Object.entries(blockOf(seed)).map(([face, own]) => [
          `${FACE}.${face}`,
          Object.fromEntries(Object.entries(own).map(([key, { value }]) => [key, value])),
        ]),
      ),
    ]),
  );
const EFI = 'c12a7328-f81f-11d2-ba4b-00a0c93ec93b';

describe('the disks of the service', () => {
  it('shows the lock, the subvolumes and what they share, and knows the system', async () => {
    const seeds: Seed[] = [
      { name: 'nvme0n1', size: 500 * GB, table: 'gpt' },
      { name: 'nvme0n1p1', size: GB, on: 'nvme0n1', offset: MIB, kind: EFI, type: 'vfat' },
      { name: 'nvme0n1p2', size: 400 * GB, on: 'nvme0n1', offset: 2 * GB, type: 'crypto_LUKS' },
      { name: 'dm-0', size: 399 * GB, type: 'btrfs', behind: 'nvme0n1p2' },
      { name: 'zram0', size: 8 * GB },
      { name: 'loop7', size: GB, type: 'btrfs', file: '/home/ann/a.img' },
    ];
    const kernel = kernelOf({
      system: new Set(['nvme0n1p1', 'nvme0n1p2', 'dm-0']),
      mounts: [
        mount('dm-0', '/home', { type: 'btrfs', root: '/home', subvolume: '/home' }),
        mount('dm-0', '/', { type: 'btrfs', root: '/root', subvolume: '/root' }),
        mount('dm-0', '/var/cache', { type: 'btrfs', root: '/root/x', subvolume: '/root' }),
      ],
    });
    const { disks } = await topologyOf(plainOf(seeds), kernel);
    expect(disks.map(({ device, place, bus }) => [device, place, bus])).toEqual([
      ['/dev/nvme0n1', 'internal', 'nvme'],
      ['/dev/loop7', 'image', 'image'],
    ]);
    const [efi, main] = disks[0]?.parts ?? [];
    expect(efi).toMatchObject({ name: 'EFI', inner: true, system: true });
    expect(main).toMatchObject({ start: 2 * GB, used: 10 * GB, format: 'btrfs', system: true });
    expect(
      main?.volumes.map(({ name, path, used, encrypted }) => [name, path, used, encrypted]),
    ).toEqual([
      ['YuzuOS', '/', undefined, true],
      ['home', '/home', undefined, true],
    ]);
  });

  it('touches no inner disk where nobody knows what the system runs from', async () => {
    const seeds: Seed[] = [{ name: 'sda', size: 10 * GB, type: 'zfs_member' }];
    const { disks } = await topologyOf(fields(plainOf(seeds)), kernelOf({ sure: false }));
    expect(disks[0]?.parts[0]?.system).toBe(true);
  });
});

describe('deeds', () => {
  const ends: (() => unknown)[] = [];
  afterEach(async () => {
    for (const end of ends.splice(0).toReversed()) await end();
  });
  const usb = {
    ConnectionBus: new Variant('s', 'usb'),
    Removable: new Variant('b', true),
    CanPowerOff: new Variant('b', true),
    Model: new Variant('s', 'Stick'),
  };
  const stick: readonly Seed[] = [
    { name: 'sda', size: 100 * GB, table: 'gpt', drive: '/d/ssd' },
    {
      name: 'sda1',
      size: 99 * GB,
      on: 'sda',
      offset: MIB,
      type: 'ext4',
      mounted: ['/'],
      drive: '/d/ssd',
    },
    { name: 'sdb', size: 64 * GB, table: 'gpt', drive: '/d/usb' },
    {
      name: 'sdb1',
      size: 30 * GB,
      on: 'sdb',
      offset: MIB,
      type: 'ext4',
      label: 'One',
      mounted: ['/run/media/ann/One'],
      drive: '/d/usb',
    },
    {
      name: 'sdb2',
      size: 20 * GB,
      on: 'sdb',
      offset: 30 * GB + MIB,
      type: 'exfat',
      label: 'Two',
      drive: '/d/usb',
    },
  ];
  async function start(run?: Parameters<typeof openStorage>[0]['run']) {
    const fake = await fakeDisks(stick, {
      '/d/ssd': { Model: new Variant('s', 'SSD') },
      '/d/usb': usb,
    });
    ends.push(fake.close);
    const report = vi.fn();
    const kernel = async (): Promise<Kernel> =>
      kernelOf({ system: new Set(['sda1']), mounts: fake.mounts() });
    const { port, stop } = await openStorage({
      service: fake.service,
      report,
      kernel,
      usage: () => Promise.reject(new Error('Nobody asks.')),
      ...(run ? { run } : {}),
    });
    ends.push(stop);
    const notes: StorageNote[] = [];
    const watch = {
      tell: (note: StorageNote) => void notes.push(note),
      signal: new AbortController().signal,
    };
    return { ...fake, port, watch, notes };
  }
  const names = (calls: readonly (readonly unknown[])[]) =>
    calls.map(([member, name]) => `${String(member)} ${String(name)}`);

  it('never changes the disk of the system', async () => {
    const { port, watch, calls } = await start();
    const wish = { name: 'X', format: 'ext4' } as const;
    const runs = /YuzuOS runs from this disk/;
    for (const id of [`disk:${at('sda')}`, `part:${at('sda1')}`, at('sda1')]) {
      await expect(port.erase?.(id, wish, watch)).rejects.toThrow(runs);
      await expect(port.restore?.(at('sdb1'), id, watch)).rejects.toThrow(runs);
    }
    await expect(port.partition?.(`disk:${at('sda')}`, [], watch)).rejects.toThrow(runs);
    await expect(port.eject(`disk:${at('sda')}`)).rejects.toThrow(runs);
    await expect(port.unmount(at('sda1'))).rejects.toThrow(runs);
    await expect(port.check(at('sda1'), watch)).rejects.toThrow(runs);
    expect(calls).toEqual([]);
  });

  it('erases a whole stick: closes it, makes a new map and one part with a password', async () => {
    const { port, watch, calls } = await start();
    const wish = { name: 'New', format: 'btrfs', scheme: 'gpt', password: 'secret' } as const;
    await port.erase?.(`disk:${at('sdb')}`, wish, watch);
    expect(names(calls)).toEqual(['Unmount sdb1', 'Format sdb', 'CreatePartitionAndFormat sdb']);
    const [, , start_, size, kind, name, , format] = calls.at(-1) ?? [];
    expect([start_, size, kind, name, format]).toEqual([
      BigInt(MIB),
      0n,
      '0fc63daf-8483-4772-8e79-3d69d8477de4',
      'New',
      'btrfs',
    ]);
  });

  it('does not take another stick for the one that was shown', async () => {
    const { port, watch, calls, change } = await start();
    change('sdb', { size: 32 * GB });
    const wish = { name: 'X', format: 'ext4' } as const;
    await expect(port.erase?.(`disk:${at('sdb')}`, wish, watch)).rejects.toThrow(
      'not there any more',
    );
    expect(calls).toEqual([]);
  });

  it('parts a disk: removes, makes smaller, then adds in the room that is free', async () => {
    const { port, watch, calls } = await start();
    const parts: PartWish[] = [
      { id: `part:${at('sdb1')}`, name: 'One', format: 'ext4', start: MIB, bytes: 20 * GB },
      { name: 'Three', format: 'exfat', start: MIB + 20 * GB, bytes: 44 * GB },
    ];
    await port.partition?.(`disk:${at('sdb')}`, parts, watch);
    expect(names(calls)).toEqual([
      'Delete sdb2',
      'Unmount sdb1',
      'Resize sdb1',
      'Resize sdb1',
      'Mount sdb1',
      'CreatePartitionAndFormat sdb',
    ]);
    const [, , from, size] = calls.at(-1) ?? [];
    expect(Number(from) % MIB).toBe(0);
    expect(Number(from)).toBeGreaterThanOrEqual(MIB + 20 * GB);
    expect(Number(from) + Number(size)).toBeLessThanOrEqual(64 * GB - MIB);
  });

  it('changes nothing where a part of the plan is not possible', async () => {
    const { port, watch, calls } = await start();
    const part = (bytes: number, start = MIB): PartWish => ({
      id: `part:${at('sdb1')}`,
      name: 'One',
      format: 'ext4',
      start,
      bytes,
    });
    const other: PartWish = { name: 'X', format: 'ext4', start: 10 * GB, bytes: 5 * GB };
    const go = (...parts: PartWish[]) => port.partition?.(`disk:${at('sdb')}`, parts, watch);
    await expect(go(part(5 * GB))).rejects.toThrow('do not fit');
    await expect(go(part(30 * GB), other)).rejects.toThrow('larger than the disk');
    await expect(go(part(90 * GB))).rejects.toThrow('larger than the disk');
    expect(calls).toEqual([]);
  });

  it('checks a volume while it is closed, and opens it again', async () => {
    const { port, watch, calls, refuse } = await start();
    expect(await port.check(at('sdb1'), watch)).toBe(true);
    expect(names(calls)).toEqual(['Unmount sdb1', 'Check sdb1', 'Mount sdb1']);
    refuse.set('Unmount', 'DeviceBusy');
    await expect(port.check(at('sdb1'), watch)).rejects.toThrow('in use');
    refuse.set('Mount', 'NotAuthorizedDismissed');
    await expect(port.mount(at('sdb2'))).rejects.toThrow('not allowed');
  });

  it('takes a stick out only when all of it is closed', async () => {
    const { port, calls } = await start();
    await port.eject(`disk:${at('sdb')}`);
    expect(names(calls)).toEqual(['Unmount sdb1', 'PowerOff usb']);
  });

  it('leaves no file behind when an image cannot be made', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'image-'));
    ends.push(() => rm(folder, { recursive: true, force: true }));
    const { port, watch, refuse, calls } = await start(async () => 'Mapped file as /dev/loop3.');
    refuse.set('Format', 'Failed');
    const wish = {
      name: 'A',
      format: 'ext4',
      bytes: 50 * MIB,
      path: join(folder, 'a.img'),
    } as const;
    await expect(port.createImage?.(wish, watch)).rejects.toThrow();
    expect(await readdir(folder)).toEqual([]);
    expect(names(calls)).toContain('Delete loop3');
  });
});
