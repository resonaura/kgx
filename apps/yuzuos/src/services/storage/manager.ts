/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createValue,
  findStorage,
  FORMATS,
  volumesIn,
  whyNot,
  type EraseWish,
  type PartWish,
  type StorageDeed,
  type StorageFind,
  type StoragePort,
  type StorageReport,
  type StorageState,
  type StorageVolume,
  type StorageWatch,
} from '@kgx/desktop';
import { fields, type Service } from '../bus.js';
import { Blocks, MIB, runTool, type Run } from './blocks.js';
import { wearOf } from './health.js';
import { attachImage, makeImage } from './images.js';
import { readKernel, type Kernel } from './kernel.js';
import { dropSnapshots, takeSnapshot, withSnapshots } from './snapshots.js';
import { FACE, topologyOf, type Place, type Topology } from './topology.js';

const GONE = 'This disk is not there any more.';
const MANAGER = '/org/freedesktop/UDisks2/Manager';
const OBJECTS = 'org.freedesktop.DBus.ObjectManager';

export interface StorageOptions {
  readonly service: Service;
  readonly report: (error: unknown) => void;
  readonly usage: (volume: StorageVolume, signal: AbortSignal) => Promise<StorageReport>;
  readonly kernel?: () => Promise<Kernel>;
  readonly run?: Run;
}

/** What makes a disk that disk, so that no other one is taken for it when it was changed. */
const markOf = ({ disk, part, volume }: StorageFind): string =>
  JSON.stringify([disk.name, disk.serial, disk.bytes, part?.start, part?.bytes, volume?.uuid]);

/** The disks of this computer, through UDisks2. Nothing here changes what the system runs from. */
export async function openStorage(options: StorageOptions): Promise<{
  readonly port: StoragePort;
  readonly stop: () => void;
}> {
  const { service, report, usage, kernel = readKernel, run = runTool } = options;
  const blocks = new Blocks(service, run);
  const { state, subscribe, set } = createValue<StorageState>({ disks: [], reading: true });
  let places: Topology['places'] = new Map();
  let turn = 0;

  const read = async (): Promise<void> => {
    turn += 1;
    const mine = turn;
    const [objects, known] = await Promise.all([blocks.objects(), kernel()]);
    const found = await topologyOf(objects, known);
    const full = await withSnapshots(found.disks, found.places, objects, known, blocks);
    const disks = await Promise.all(
      full.map(async (disk) => {
        const drive = found.places.get(disk.id)?.drive;
        if (drive === undefined || !fields(objects[drive])[`${FACE}.NVMe.Controller`]) return disk;
        const [more] = await blocks
          .call(drive, 'NVMe.Controller.SmartGetAttributes')
          .catch((): readonly unknown[] => []);
        return { ...disk, health: { ...disk.health, ...wearOf(fields(more)) } };
      }),
    );
    // What was asked for later knows better.
    if (mine !== turn) return;
    places = found.places;
    set(() => ({ disks, reading: false }));
  };

  const find = (id: string): StorageFind => {
    const found = findStorage(state(), id);
    if (!found) throw new Error(GONE);
    return found;
  };
  const placeOf = (id: string): Place => {
    const place = places.get(id);
    if (!place) throw new Error(GONE);
    return place;
  };
  /** Looks again right before a deed: a stick can have been changed for another meanwhile. */
  const allowed = async (id: string, deed: StorageDeed): Promise<StorageFind> => {
    const before = markOf(find(id));
    await read();
    const found = find(id);
    if (markOf(found) !== before) throw new Error(GONE);
    const reason = whyNot(found, deed);
    if (reason) throw new Error(reason.text);
    return found;
  };
  const close = async (found: StorageFind): Promise<void> => {
    const own = new Map(
      volumesIn(found).flatMap(({ id }) => {
        const place = places.get(id);
        return place ? [[place.block, place] as const] : [];
      }),
    );
    for (const place of own.values()) await blocks.close(place);
  };
  /** Does a deed and shows what came of it, also where it went wrong. */
  const then = async <T>(deed: () => Promise<T>): Promise<T> => {
    try {
      return await deed();
    } finally {
      await read().catch(report);
    }
  };
  const open = async (id: string, password?: string): Promise<string> => {
    const { volume } = find(id);
    if (volume?.path !== undefined) return volume.path;
    return blocks.mount(placeOf(id), password, volume?.locked === true);
  };

  const eject = async (id: string): Promise<void> => {
    const found = await allowed(id, 'eject');
    const { block, drive } = placeOf(id);
    await close(found);
    if (found.disk.place === 'image') return blocks.detach(block);
    if (drive === undefined) return;
    const about = fields(fields((await blocks.objects())[drive])[`${FACE}.Drive`]);
    if (about.Ejectable === true) await blocks.call(drive, 'Drive.Eject');
    else if (about.CanPowerOff === true) await blocks.call(drive, 'Drive.PowerOff');
  };

  const check = async (id: string, { tell, signal }: StorageWatch): Promise<boolean> => {
    await read();
    const found = find(id);
    let good = found.disk.health.state !== 'failing';
    if (!good) tell({ text: 'The disk itself says that it is failing.' });
    for (const volume of volumesIn(found)) {
      signal.throwIfAborted();
      const { name } = volume;
      const place = placeOf(volume.id);
      if (volume.system) {
        const text = 'YuzuOS runs from “{name}”, so its file system cannot be checked now.';
        if (found.volume)
          throw new Error('YuzuOS runs from this disk, so it cannot be checked now.');
        tell({ text: { text, values: { name } } });
        continue;
      }
      if (volume.locked) {
        if (found.volume) throw new Error('This disk opens only with a password.');
        continue;
      }
      tell({ text: { text: 'Checking the file system of “{name}”', values: { name } } });
      const own = { block: place.clear ?? place.block, bytes: place.bytes };
      if (volume.path !== undefined) await blocks.close(own);
      try {
        const [fine] = await blocks.call(own.block, 'Filesystem.Check');
        if (fine !== true) {
          good = false;
          tell({ text: { text: 'The file system of “{name}” has faults.', values: { name } } });
        }
      } finally {
        if (volume.path !== undefined) await blocks.mount(own);
      }
    }
    return good;
  };

  const erase = async (id: string, wish: EraseWish, { tell }: StorageWatch): Promise<void> => {
    const found = await allowed(id, 'erase');
    const { block } = placeOf(id);
    tell({ text: 'Closing the volumes' });
    await close(found);
    tell({ text: 'Making a new file system' });
    if (found.part) {
      await blocks.erase(block, wish, found.part.start !== undefined);
      return;
    }
    const scheme = wish.scheme ?? 'gpt';
    await blocks.map(block, scheme);
    await blocks.add(block, scheme, MIB, 0, wish);
  };

  const partition = async (
    id: string,
    wishes: readonly PartWish[],
    { tell }: StorageWatch,
  ): Promise<void> => {
    const { disk } = await allowed(id, 'partition');
    const { block } = placeOf(id);
    const last = disk.bytes - MIB;
    const plan = [...wishes]
      .sort((a, b) => a.start - b.start)
      .map((wish) => {
        const old = disk.parts.find((part) => part.id === wish.id);
        if (wish.id !== undefined && !old) throw new Error(GONE);
        if (old) return { wish, old, start: old.start ?? 0, bytes: wish.bytes };
        const start = Math.max(MIB, Math.ceil(wish.start / MIB) * MIB);
        const end = Math.min(last, Math.floor((wish.start + wish.bytes) / MIB) * MIB);
        return { wish, old, start, bytes: end - start };
      });
    // All of the plan has to be possible before the first part goes.
    let end = 0;
    for (const { start, bytes, old, wish } of plan) {
      if (start < end || bytes <= 0 || start + bytes > disk.bytes)
        throw new Error('The parts are larger than the disk.');
      end = start + bytes;
      if (!old || old.bytes === wish.bytes) continue;
      if (
        old.start === undefined ||
        !/^(btrfs|ext4)$/.test(old.format) ||
        old.volumes.some(({ encrypted }) => encrypted)
      )
        throw new Error('This partition cannot be resized.');
      const used = old.used ?? old.volumes[0]?.used;
      if (wish.bytes < old.bytes && (used === undefined || wish.bytes < used))
        throw new Error('The files do not fit into a part so small.');
    }
    const kept = new Set(plan.map(({ old }) => old?.id));
    const gone = disk.parts.filter((part) => !kept.has(part.id));
    if (disk.scheme === undefined && kept.size > (kept.has(undefined) ? 1 : 0))
      throw new Error('This disk has no parts yet. Erase it first.');
    if (gone.length > 0) tell({ text: 'Closing the volumes' });
    for (const part of gone) {
      await close({ disk, part });
      if (disk.scheme !== undefined) await blocks.remove(placeOf(part.id).block);
    }
    const scheme = disk.scheme ?? 'gpt';
    if (disk.scheme === undefined) await blocks.map(block, scheme);
    const making = ({ name }: PartWish): void =>
      tell({ text: { text: 'Making the part “{name}”', values: { name } } });
    // Room is given up before anything takes it.
    for (const smaller of [true, false])
      for (const { old, wish } of plan) {
        if (!old || old.bytes === wish.bytes || wish.bytes < old.bytes !== smaller) continue;
        making(wish);
        await blocks.resize(placeOf(old.id), old.format, wish.bytes, smaller);
      }
    for (const { old, wish, start, bytes } of plan) {
      if (old) continue;
      making(wish);
      await blocks.add(block, scheme, start, bytes, wish);
    }
  };

  const restore = async (
    from: string,
    to: string,
    { tell, signal }: StorageWatch,
  ): Promise<void> => {
    const target = await allowed(to, 'restore');
    const source = find(from).volume;
    if (!source?.path || source.system || !target.volume || from === to)
      throw new Error('Both volumes have to be open.');
    if (source.used === undefined || source.used > target.volume.bytes)
      throw new Error('The files do not fit there.');
    const format = FORMATS.find((one) => one === source.format);
    if (!format) throw new Error('This disk cannot be changed.');
    const { name } = source;
    tell({ text: 'Making a new file system' });
    await close(target);
    await blocks.erase(placeOf(to).block, { name, format }, target.part?.start !== undefined);
    await read();
    tell({ text: { text: 'Copying the files of “{name}”', values: { name } } });
    await blocks.copy(source.path, await open(to), signal);
  };

  const openPath = (id: string): { place: Place; path: string; volume: StorageVolume } => {
    const { volume } = find(id);
    if (volume?.path === undefined) throw new Error('This disk is not open.');
    return { place: placeOf(id), path: volume.path, volume };
  };

  const port: StoragePort = {
    state,
    subscribe,
    refresh: read,
    mount: (id, password) => then(async () => void (await open(id, password))),
    unmount: (id) => then(async () => close(await allowed(id, 'unmount'))),
    eject: (id) => then(() => eject(id)),
    check: (id, watch) => then(() => check(id, watch)),
    erase: (id, wish, watch) => then(() => erase(id, wish, watch)),
    partition: (id, wishes, watch) => then(() => partition(id, wishes, watch)),
    restore: (from, to, watch) => then(() => restore(from, to, watch)),
    createImage: (wish, watch) => then(() => makeImage(blocks, wish, watch)),
    openImage: (path, password) =>
      then(async () => {
        if (state().disks.some(({ file }) => file === path)) return;
        const block = await attachImage(blocks, path);
        try {
          await read();
          const disk = state().disks.find(({ id }) => placeOf(id).block === block);
          const volumes = disk?.parts.flatMap((part) => (part.inner ? [] : part.volumes)) ?? [];
          if (volumes.length === 0)
            throw new Error('This file is not a disk image that can be opened here.');
          for (const { id } of volumes) await open(id, password);
        } catch (error) {
          await blocks.detach(block).catch(report);
          throw error;
        }
      }),
    createSnapshot: (id, name) =>
      then(() => {
        const { place, path, volume } = openPath(id);
        if (volume.snapshots === undefined) throw new Error('This volume cannot have snapshots.');
        return takeSnapshot(blocks, place, path, name);
      }),
    removeSnapshots: (id, gone) =>
      then(() => {
        const { place, path, volume } = openPath(id);
        const own = volume.snapshots?.filter((one) => gone.includes(one.id)) ?? [];
        return dropSnapshots(blocks, place, path, own);
      }),
    report: async (id, signal) => usage(openPath(id).volume, signal),
  };

  // The module for Btrfs is loaded only when somebody asks. Not every computer has it.
  await service
    .call(MANAGER, `${FACE}.Manager.EnableModule`, 'sb', ['btrfs', true])
    .catch(() => undefined);
  const stop = await service.follow(read, report, [
    [OBJECTS, 'InterfacesAdded'],
    [OBJECTS, 'InterfacesRemoved'],
  ]);
  return { port, stop };
}
