/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createValue,
  findStorage,
  whyNot,
  type EraseWish,
  type StorageDeed,
  type StorageDisk,
  type StorageFind,
  type StoragePort,
  type StorageState,
  type StorageVolume,
  type StorageWatch,
  type StorePort,
  type Volume,
  type VolumesPort,
} from '@kgx/desktop';
import type { FsService } from '@kgx/yuzu-host';
import { createFakeVolumes, type FakeVolume } from '../fake.js';
import { checkFiles } from './check.js';
import { filesOf, headOf, packImage, putFiles, unpackImage } from './image.js';
import {
  lockOf,
  modelOf,
  opens,
  readModel,
  type DiskSeed,
  type PageDisk,
  type PagePart,
} from './model.js';
import { reportOf } from './report.js';
import { copyInto, drop, empty, sizeOf } from './walk.js';

export interface PageDisksOptions {
  /** The disks that a visitor finds at first. */
  readonly disks: readonly DiskSeed[];
  readonly servers: readonly FakeVolume[];
  readonly store: StorePort;
  /** The name of the disk that the system is on. */
  readonly name: string;
  /** What the browser gives to this page, which is the disk that the system is on. */
  readonly estimate: () => Promise<{ readonly usage?: number; readonly quota?: number }>;
  readonly now?: () => number;
}
export interface PageDisks {
  readonly volumes: VolumesPort;
  readonly storage: StoragePort;
  /** What could not be read or kept. */
  readonly stop: () => void;
}

const MEDIA = '/media';
const SNAPSHOTS = `${MEDIA}/.snapshots`;
export const PAGE_DISK = 'page';
const PAGE_VOLUME = 'page-system';
const SETTLE_MS = 300;

/** Letters of the devices: `/dev/sda`, `/dev/sdb` and so on. */
const deviceAt = (at: number): string => `/dev/sd${String.fromCharCode(97 + (at % 26))}`;

/**
 * Disks for a page. That of the system is what the browser gives to it, with the true numbers; the
 * others are folders on it, which can be erased, parted, closed and packed into images for real.
 */
export async function createPageDisks(
  fs: FsService,
  options: PageDisksOptions,
): Promise<PageDisks> {
  const { store, estimate, name: systemName, now = Date.now } = options;
  const servers = createFakeVolumes(fs, options.servers);
  let model = readModel(store.load()) ?? (await modelOf(options.disks));
  const storage = createValue<StorageState>({ disks: [], reading: true });
  const volumes = createValue<readonly Volume[]>([]);

  const volumeOf = async (part: PagePart, device: string): Promise<StorageVolume> => {
    const { id, name, format, bytes, folder, open, lock, snapshots } = part;
    const own = {
      id,
      name,
      device,
      format,
      bytes,
      ...(lock ? { encrypted: true } : {}),
      ...(lock && !open ? { locked: true } : {}),
    };
    if (!open) return own;
    const [files, ...kept] = await Promise.all([
      sizeOf(fs, folder),
      ...snapshots.map((one) => sizeOf(fs, one.folder)),
    ]);
    const used = Math.min(
      bytes,
      kept.reduce((sum, size) => sum + size, files),
    );
    return {
      ...own,
      used,
      free: bytes - used,
      path: folder,
      ...(format === 'btrfs'
        ? {
            snapshots: snapshots.map((one, at) => ({
              id: one.id,
              name: one.name,
              made: one.made,
              size: kept[at] ?? 0,
              path: one.folder,
            })),
          }
        : {}),
    };
  };
  const diskOf = async (disk: PageDisk, at: number): Promise<StorageDisk> => ({
    id: disk.id,
    name: disk.name,
    device: deviceAt(at),
    bus: disk.bus,
    place: disk.place,
    bytes: disk.bytes,
    scheme: disk.scheme,
    ejectable: true,
    health: { state: 'unsupported' },
    ...(disk.file === undefined ? {} : { file: disk.file }),
    parts: await Promise.all(
      disk.parts.map(async (part, nth) => ({
        id: `${part.id}-part`,
        device: `${deviceAt(at)}${nth + 1}`,
        name: part.name,
        bytes: part.bytes,
        format: part.format,
        volumes: [await volumeOf(part, `${deviceAt(at)}${nth + 1}`)],
      })),
    ),
  });
  const systemDisk = async (): Promise<StorageDisk> => {
    const { usage = 0, quota = usage } = await estimate();
    const volume: StorageVolume = {
      id: PAGE_VOLUME,
      name: systemName,
      device: 'indexeddb',
      format: '',
      bytes: quota,
      used: usage,
      free: Math.max(0, quota - usage),
      path: '/',
      system: true,
    };
    return {
      id: PAGE_DISK,
      name: systemName,
      device: 'indexeddb',
      bus: 'page',
      place: 'internal',
      bytes: quota,
      ejectable: false,
      health: { state: 'unsupported' },
      parts: [
        {
          id: `${PAGE_VOLUME}-part`,
          device: 'indexeddb',
          name: systemName,
          bytes: quota,
          format: '',
          volumes: [volume],
        },
      ],
    };
  };

  const showVolumes = (): void =>
    volumes.set(() => [
      ...model.disks.flatMap(({ parts, place }) =>
        parts.map(({ id, name, bytes, folder, open, lock }): Volume => ({
          id,
          name,
          kind: place === 'image' ? 'disk' : 'removable',
          size: bytes,
          ejectable: true,
          ...(open ? { path: folder } : lock ? { locked: true } : {}),
        })),
      ),
      ...servers.state(),
    ]);
  let turn = 0;
  const read = async (): Promise<void> => {
    turn += 1;
    const mine = turn;
    const disks = await Promise.all([systemDisk(), ...model.disks.map(diskOf)]);
    // What was asked for later knows better.
    if (mine === turn) storage.set(() => ({ disks, reading: false }));
  };
  const keep = async (disks: readonly PageDisk[], next = model.next): Promise<void> => {
    model = { version: 1, next, disks };
    store.save(JSON.stringify(model));
    showVolumes();
    await read();
  };
  const patch = (id: string, change: (part: PagePart) => PagePart): Promise<void> =>
    keep(
      model.disks.map((disk) => ({
        ...disk,
        parts: disk.parts.map((part) => (part.id === id ? change(part) : part)),
      })),
    );
  const partOf = (id: string): PagePart => {
    const plain = id.replace(/-part$/, '');
    const part = model.disks.flatMap(({ parts }) => parts).find((one) => one.id === plain);
    if (!part) throw new Error('This disk is not there any more.');
    return part;
  };
  const allowed = (id: string, deed: StorageDeed): StorageFind => {
    const found = findStorage(storage.state(), id);
    if (!found) throw new Error('This disk is not there any more.');
    const reason = whyNot(found, deed);
    if (reason) throw new Error(reason.text);
    return found;
  };
  /** A folder that nothing has yet. */
  const folderFor = async (name: string): Promise<string> => {
    const plain = name.trim().replaceAll('/', '-') || 'Untitled';
    const taken = new Set(model.disks.flatMap(({ parts }) => parts.map(({ folder }) => folder)));
    for (let nth = 1; ; nth += 1) {
      const folder = `${MEDIA}/${nth === 1 ? plain : `${plain} ${nth}`}`;
      if (taken.has(folder)) continue;
      const there = await fs.stat(folder);
      if (!there || (there.kind === 'folder' && (await fs.list(folder)).length === 0))
        return folder;
    }
  };
  const fresh = async (wish: EraseWish, bytes: number, id: string): Promise<PagePart> => {
    const folder = await folderFor(wish.name);
    await fs.makeFolder(folder);
    return {
      id,
      name: wish.name.trim(),
      format: wish.format,
      bytes,
      folder,
      open: true,
      ...(wish.password === undefined ? {} : { lock: await lockOf(wish.password) }),
      snapshots: [],
    };
  };
  const clear = async (part: PagePart): Promise<void> => {
    await drop(fs, part.folder);
    for (const { folder } of part.snapshots) await drop(fs, folder);
  };

  const mount = async (id: string, password?: string): Promise<string> => {
    const part = partOf(id);
    if (part.open) return part.folder;
    if (part.lock) {
      if (password === undefined) throw new Error('This disk opens only with a password.');
      if (!(await opens(part.lock, password)))
        throw new Error('This is not the password of the disk.');
    }
    await patch(part.id, (one) => ({ ...one, open: true }));
    return part.folder;
  };
  const secrets = new Map<string, string>();
  const writeImage = async (disk: PageDisk): Promise<void> => {
    const [part] = disk.parts;
    if (!part || disk.file === undefined) return;
    const secret = secrets.get(disk.id);
    if (part.lock && secret === undefined)
      throw new Error(
        'Open the image again with its password first, so that its files can be kept.',
      );
    const head = { name: part.name, format: part.format, bytes: part.bytes };
    await fs.write(disk.file, await packImage(head, await filesOf(fs, part.folder), secret));
  };
  const ejectDisk = async (id: string): Promise<void> => {
    allowed(id, 'eject');
    const disk = model.disks.find((one) => one.id === id);
    if (disk?.place !== 'image')
      return keep(
        model.disks.map((one) =>
          one.id === id
            ? { ...one, parts: one.parts.map((part) => ({ ...part, open: false })) }
            : one,
        ),
      );
    // The files go back into the image before their folder goes.
    await writeImage(disk);
    for (const part of disk.parts) await clear(part);
    secrets.delete(id);
    return keep(model.disks.filter((one) => one.id !== id));
  };
  const addImage = (part: PagePart, file: string, password?: string): Promise<void> => {
    const id = `image-${model.next}`;
    if (password !== undefined) secrets.set(id, password);
    const disk: PageDisk = {
      id,
      name: file.slice(file.lastIndexOf('/') + 1),
      bus: 'image',
      place: 'image',
      bytes: part.bytes,
      scheme: 'gpt',
      parts: [part],
      file,
    };
    return keep([...model.disks, disk], model.next + 1);
  };

  const check = (id: string, watch: StorageWatch): Promise<boolean> => {
    const found = findStorage(storage.state(), id);
    if (!found) return Promise.reject(new Error('This disk is not there any more.'));
    if (found.disk.id === PAGE_DISK)
      return checkFiles(fs, [{ name: systemName, folder: fs.places.home }], watch);
    const own = model.disks.find((one) => one.id === found.disk.id)?.parts ?? [];
    const parts = found.part ? [partOf(found.part.id)] : own;
    return checkFiles(
      fs,
      parts.filter(({ open }) => open),
      watch,
    );
  };

  const erase = async (id: string, wish: EraseWish, { tell }: StorageWatch): Promise<void> => {
    const { disk, part } = allowed(id, 'erase');
    const own = model.disks.find((one) => one.id === disk.id);
    if (!own) throw new Error('This disk is not there any more.');
    const old = part ? [partOf(part.id)] : own.parts;
    tell({ text: { text: 'Closing the volumes' }, share: 0.1 });
    for (const one of old) await clear(one);
    tell({ text: { text: 'Making a new file system' }, share: 0.6 });
    const next = await fresh(wish, part?.bytes ?? own.bytes, old[0]?.id ?? `volume-${model.next}`);
    if (own.place === 'image') {
      if (wish.password === undefined) secrets.delete(own.id);
      else secrets.set(own.id, wish.password);
    }
    await keep(
      model.disks.map((one) =>
        one.id !== own.id
          ? one
          : {
              ...one,
              scheme: part ? one.scheme : (wish.scheme ?? one.scheme),
              parts: part ? one.parts.map((it) => (it.id === next.id ? next : it)) : [next],
            },
      ),
      model.next + 1,
    );
  };

  const port: StoragePort = {
    state: storage.state,
    subscribe: storage.subscribe,
    refresh: read,
    mount: async (id, password) => void (await mount(id, password)),
    unmount: async (id) => {
      allowed(id, 'unmount');
      await patch(partOf(id).id, (one) => ({ ...one, open: false }));
    },
    eject: ejectDisk,
    check,
    erase,
    partition: async (id, wishes, { tell }) => {
      const { disk } = allowed(id, 'partition');
      if (wishes.reduce((sum, { bytes }) => sum + bytes, 0) > disk.bytes)
        throw new Error('The parts are larger than the disk.');
      const own = model.disks.find((one) => one.id === id);
      if (!own || own.place === 'image') throw new Error('This disk cannot be changed.');
      const stay = new Set(wishes.flatMap((wish) => (wish.id === undefined ? [] : [wish.id])));
      for (const part of own.parts) {
        const wish = wishes.find((one) => one.id === `${part.id}-part`);
        const used = disk.parts.find((one) => one.id === wish?.id)?.volumes[0]?.used ?? 0;
        if (wish && wish.bytes < used)
          throw new Error('The files do not fit into a part so small.');
      }
      for (const part of own.parts) if (!stay.has(`${part.id}-part`)) await clear(part);
      const parts: PagePart[] = [];
      let { next } = model;
      for (const [at, wish] of wishes.entries()) {
        tell({
          text: { text: 'Making the part “{name}”', values: { name: wish.name } },
          share: at / wishes.length,
        });
        const old = own.parts.find((part) => `${part.id}-part` === wish.id);
        parts.push(
          old ? { ...old, bytes: wish.bytes } : await fresh(wish, wish.bytes, `volume-${next}`),
        );
        // The next one is not to take the folder of this one.
        const last = parts.at(-1);
        if (!old && last) await fs.write(`${last.folder}/.new`, '');
        next += 1;
      }
      for (const part of parts)
        if (await fs.stat(`${part.folder}/.new`)) await fs.remove(`${part.folder}/.new`);
      await keep(
        model.disks.map((one) => (one.id === id ? { ...one, parts } : one)),
        next,
      );
    },
    restore: async (from, to, { tell, signal }) => {
      allowed(to, 'restore');
      const source = findStorage(storage.state(), from)?.volume;
      const target = findStorage(storage.state(), to)?.volume;
      if (!source?.path || !target?.path || source.system || from === to)
        throw new Error('Both volumes have to be open.');
      if ((source.used ?? 0) > target.bytes) throw new Error('The files do not fit there.');
      tell({
        text: { text: 'Copying the files of “{name}”', values: { name: source.name } },
        share: 0,
      });
      await empty(fs, target.path);
      await copyInto(fs, source.path, target.path, signal, (share) => tell({ text: '', share }));
      await read();
    },
    createImage: async ({ name, format, bytes, path, from, password }, { tell, signal }) => {
      tell({ text: { text: 'Making the image “{name}”', values: { name } }, share: 0.1 });
      const files = from === undefined ? [] : await filesOf(fs, from, signal);
      if (files.reduce((sum, { data }) => sum + data.length, 0) > bytes)
        throw new Error('The files do not fit there.');
      await fs.write(path, await packImage({ name, format, bytes }, files, password));
      const wish = { name, format, ...(password === undefined ? {} : { password }) };
      const part = await fresh(wish, bytes, `volume-${model.next}`);
      await putFiles(fs, part.folder, files);
      await addImage(part, path, password);
    },
    openImage: async (path, password) => {
      if (model.disks.some(({ file }) => file === path)) return;
      const bytes = await fs.read(path);
      const [{ name, format, bytes: size }] = headOf(bytes);
      const files = await unpackImage(bytes, password);
      const wish = { name, format, ...(password === undefined ? {} : { password }) };
      const part = await fresh(wish, size, `volume-${model.next}`);
      await putFiles(fs, part.folder, files);
      await addImage(part, path, password);
    },
    createSnapshot: async (id, name) => {
      const part = partOf(id);
      if (!part.open || part.format !== 'btrfs')
        throw new Error('This volume cannot have snapshots.');
      const key = `snapshot-${model.next}`;
      const folder = `${SNAPSHOTS}/${key}`;
      await fs.makeFolder(folder);
      await copyInto(fs, part.folder, folder, new AbortController().signal);
      model = { ...model, next: model.next + 1 };
      await patch(part.id, (one) => ({
        ...one,
        snapshots: [...one.snapshots, { id: key, name, made: now(), folder }],
      }));
    },
    removeSnapshots: async (id, gone) => {
      const part = partOf(id);
      for (const one of part.snapshots) if (gone.includes(one.id)) await drop(fs, one.folder);
      await patch(part.id, (one) => ({
        ...one,
        snapshots: one.snapshots.filter((it) => !gone.includes(it.id)),
      }));
    },
    report: async (id, signal) => {
      const volume = findStorage(storage.state(), id)?.volume;
      if (volume?.path === undefined) throw new Error('This disk is not open.');
      return reportOf(fs, volume, signal);
    },
  };

  showVolumes();
  await read();
  let later: ReturnType<typeof setTimeout> | undefined;
  const failed = (error: unknown): void =>
    storage.set((state) => ({
      ...state,
      trouble: error instanceof Error ? error.message : String(error),
    }));
  const stops = [
    fs.watch('/', () => {
      clearTimeout(later);
      later = setTimeout(() => void read().catch(failed), SETTLE_MS);
    }),
    servers.subscribe(showVolumes),
  ];
  const isServer = (id: string): boolean => servers.state().some((one) => one.id === id);
  return {
    storage: port,
    volumes: {
      state: volumes.state,
      subscribe: volumes.subscribe,
      mount: (id, password) => (isServer(id) ? servers.mount(id, password) : mount(id, password)),
      eject: (id) => {
        if (isServer(id)) return servers.eject(id);
        const disk = model.disks.find(({ parts }) => parts.some((part) => part.id === id));
        return disk
          ? ejectDisk(disk.id)
          : Promise.reject(new Error('This disk is not there any more.'));
      },
      connect: servers.connect,
    },
    stop: () => {
      clearTimeout(later);
      for (const stop of stops) stop();
    },
  };
}
