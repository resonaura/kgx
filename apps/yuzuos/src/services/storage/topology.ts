/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DiskBus, StorageDisk, StoragePart, StorageVolume } from '@kgx/desktop';
import { fields, number, text, type Properties } from '../bus.js';
import type { Kernel, KernelMount } from './kernel.js';
import { healthOf } from './health.js';

export const FACE = 'org.freedesktop.UDisks2';

/** The objects of the service that are behind something the program shows. */
export interface Place {
  /** The block device with the data, or with the lock over them. */
  readonly block: string;
  /** What is behind the lock, while it is open. */
  readonly clear?: string;
  readonly drive?: string;
  readonly start?: number;
  readonly bytes: number;
}
export interface Topology {
  readonly disks: readonly StorageDisk[];
  readonly places: ReadonlyMap<string, Place>;
}

/** `/media/stick` from the bytes of a path with a zero at the end. */
export const pathOf = (bytes: unknown): string =>
  Array.isArray(bytes)
    ? Buffer.from(bytes.filter((byte) => typeof byte === 'number' && byte !== 0)).toString('utf8')
    : '';

interface Block {
  readonly id: string;
  readonly faces: Properties;
  readonly about: Properties;
  readonly name: string;
  readonly bytes: number;
}

/** Parts that computers start from or that hold no files: their names, by their kind. */
const INNER: Readonly<Record<string, string>> = {
  'c12a7328-f81f-11d2-ba4b-00a0c93ec93b': 'EFI',
  '21686148-6449-6e6f-744e-656564454649': 'BIOS Boot',
  'bc13c2ff-59e6-4262-a352-b275fd6f7172': 'Boot',
  'e3c9e316-0b5c-4db8-817d-f92df00215ae': 'Microsoft Reserved',
  'de94bba4-06d1-4d40-a16a-bfd50179d6ac': 'Windows Recovery',
  '0657fd6d-a4ab-43c4-84e5-0933c84b4f4f': 'Swap',
  '0x82': 'Swap',
  '0xef': 'EFI',
};
const face = ({ faces }: Block, name: string): Properties => fields(faces[`${FACE}.${name}`]);
const has = ({ faces }: Block, name: string): boolean => faces[`${FACE}.${name}`] !== undefined;

function busOf(block: Block, drive: Properties, isImage: boolean): DiskBus {
  if (isImage) return 'image';
  if (drive.Optical === true) return 'optical';
  const by = text(drive.ConnectionBus);
  if (by === 'usb') return 'usb';
  if (by === 'sdio') return 'card';
  if (/^x?vd/.test(block.name) || /qemu|vbox|vmware|virtual/i.test(text(drive.Vendor)))
    return 'virtual';
  return block.name.startsWith('nvme') ? 'nvme' : 'sata';
}

/** The disks among all objects of the service, with what the kernel knows of them. */
export async function topologyOf(objects: Properties, kernel: Kernel): Promise<Topology> {
  const places = new Map<string, Place>();
  const blocks = Object.entries(objects).flatMap(([id, given]): readonly Block[] => {
    const faces = fields(given);
    if (faces[`${FACE}.Block`] === undefined) return [];
    const about = fields(faces[`${FACE}.Block`]);
    const name = pathOf(about.Device).split('/').at(-1) ?? '';
    return [{ id, faces, about, name, bytes: number(about.Size) }];
  });
  const clearOf = new Map(
    blocks.flatMap((block) => {
      const behind = text(block.about.CryptoBackingDevice);
      return objects[behind] === undefined ? [] : [[behind, block] as const];
    }),
  );
  const isInner = (block: Block): boolean =>
    INNER[text(face(block, 'Partition').Type).toLowerCase()] !== undefined ||
    text(block.about.IdType) === 'swap';
  const needed = (names: readonly string[]): boolean =>
    names.some((name) => kernel.system.has(name));

  const volumesOf = async (block: Block): Promise<readonly StorageVolume[]> => {
    const clear = clearOf.get(block.id);
    const encrypted = has(block, 'Encrypted');
    const inside = encrypted ? clear : block;
    if (!encrypted && !has(block, 'Filesystem')) return [];
    // What is open but has no files itself, as with LVM, is shown by what lies in it.
    if (inside && encrypted && !has(inside, 'Filesystem')) return [];
    const about = inside?.about ?? block.about;
    const format = inside ? text(about.IdType) : '';
    places.set(block.id, {
      block: block.id,
      ...(clear ? { clear: clear.id } : {}),
      bytes: block.bytes,
    });
    const open: readonly KernelMount[] = inside
      ? kernel.mounts.filter(({ device }) => device === inside.name)
      : [];
    const whole = open.filter(({ root, subvolume = '/' }) => root === subvolume);
    const roots = new Map<string, KernelMount>();
    // The root of the system is told before any other place of the same files.
    for (const mount of [...whole].sort((a, b) => a.path.length - b.path.length))
      if (!roots.has(mount.root)) roots.set(mount.root, mount);
    const own = {
      device: `/dev/${block.name}`,
      format,
      bytes: inside?.bytes ?? block.bytes,
      ...(text(about.IdUUID) === '' ? {} : { uuid: text(about.IdUUID) }),
      ...(needed([block.name, inside?.name ?? block.name]) ? { system: true } : {}),
      ...(encrypted ? { encrypted: true } : {}),
      ...(inside ? {} : { locked: true }),
      ...(about.ReadOnly === true ? { readOnly: true } : {}),
    };
    const label =
      text(about.HintName) ||
      text(about.IdLabel) ||
      text(face(block, 'Partition').Name) ||
      text(block.about.IdLabel);
    const named = (path: string): string => label || (path === '/' ? 'YuzuOS' : block.name);
    const [first, ...others] = [...roots.values()];
    if (!first) return [{ ...own, id: block.id, name: named('') }];
    const space = await kernel.space(first.path);
    const shown = (mount: KernelMount, id: string, name: string): StorageVolume => ({
      ...own,
      id,
      name,
      path: mount.path,
      ...(mount.readOnly ? { readOnly: true } : {}),
      ...(space ? { free: space.free } : {}),
      // The subvolumes share the room, and only a privileged count says which of them takes what.
      ...(space && others.length === 0 ? { used: space.used } : {}),
      ...(/^(btrfs|ext\d|xfs|f2fs)$/.test(format) ? { owners: true } : {}),
    });
    if (others.length === 0) return [shown(first, block.id, named(first.path))];
    return [first, ...others].map((mount, at) => {
      const id = at === 0 ? block.id : `${block.id}#${mount.root}`;
      const place = places.get(block.id);
      if (place) places.set(id, place);
      return shown(mount, id, mount.path === '/' ? named('/') : mount.root.replace(/^\//, ''));
    });
  };

  // Logical volumes and arrays lie on parts of disks, and are shown there.
  const stacked = blocks.filter(
    (block) =>
      /^(dm-|md)/.test(block.name) && objects[text(block.about.CryptoBackingDevice)] === undefined,
  );
  const partOf = async (block: Block, device: Block): Promise<StoragePart> => {
    const about = face(block, 'Partition');
    const upper = stacked.filter(({ name }) => kernel.under(name).has(block.name));
    const own = await volumesOf(block);
    const volumes = [...own, ...(await Promise.all(upper.map(volumesOf))).flat()];
    const id = `part:${block.id}`;
    const start = block === device ? undefined : number(about.Offset);
    const clear = clearOf.get(block.id);
    places.set(id, {
      block: block.id,
      ...(clear ? { clear: clear.id } : {}),
      ...(start === undefined ? {} : { start }),
      bytes: block.bytes,
    });
    const known = INNER[text(about.Type).toLowerCase()];
    const path = own[0]?.path;
    const space = own.length > 1 && path !== undefined ? await kernel.space(path) : undefined;
    return {
      id,
      device: `/dev/${block.name}`,
      name:
        text(about.Name) || known || (volumes.length === 1 ? volumes[0]?.name : '') || block.name,
      ...(start === undefined ? {} : { start }),
      bytes: block.bytes,
      ...(space ? { used: space.used } : {}),
      format: own[0]?.format || text(block.about.IdType),
      volumes,
      ...(isInner(block) ? { inner: true } : {}),
      ...(needed([block.name]) ? { system: true } : {}),
    };
  };

  const wholes = blocks.filter((block) => {
    if (has(block, 'Partition') || block.bytes === 0 || block.about.HintIgnore === true)
      return false;
    if (/^(ram|zram|fd|dm-|md)/.test(block.name)) return false;
    if (!has(block, 'Loop')) return true;
    // The images that packages bring are of the system, and no person has opened them.
    return (
      pathOf(face(block, 'Loop').BackingFile) !== '' && number(face(block, 'Loop').SetupByUID) > 0
    );
  });
  const disks = await Promise.all(
    wholes.map(async (block): Promise<StorageDisk> => {
      const table = face(block, 'PartitionTable');
      const drivePath = text(block.about.Drive);
      const drive = fields(fields(objects[drivePath])[`${FACE}.Drive`]);
      const isImage = has(block, 'Loop');
      const file = pathOf(face(block, 'Loop').BackingFile);
      const inside = blocks
        .filter((one) => text(face(one, 'Partition').Table) === block.id)
        // One that only holds others is no room of its own.
        .filter((one) => face(one, 'Partition').IsContainer !== true)
        .sort((a, b) => number(face(a, 'Partition').Offset) - number(face(b, 'Partition').Offset));
      const holds = has(block, 'PartitionTable')
        ? inside
        : has(block, 'Filesystem') || text(block.about.IdUsage) !== ''
          ? [block]
          : [];
      const parts = await Promise.all(holds.map((one) => partOf(one, block)));
      const bus = busOf(block, drive, isImage);
      const outside =
        bus === 'usb' ||
        drive.Removable === true ||
        drive.MediaRemovable === true ||
        bus === 'optical';
      const id = `disk:${block.id}`;
      places.set(id, {
        block: block.id,
        ...(objects[drivePath] === undefined ? {} : { drive: drivePath }),
        bytes: block.bytes,
      });
      const scheme = text(table.Type);
      const model = [text(drive.Vendor), text(drive.Model)].filter(Boolean).join(' ');
      const safe = kernel.sure || outside || isImage;
      return {
        id,
        name: isImage ? (file.split('/').at(-1) ?? file) : model || `/dev/${block.name}`,
        device: `/dev/${block.name}`,
        bus,
        place: isImage ? 'image' : outside ? 'external' : 'internal',
        bytes: block.bytes,
        ...(scheme === 'gpt' || scheme === 'dos' ? { scheme } : {}),
        ...(text(drive.Serial) === '' ? {} : { serial: text(drive.Serial) }),
        ...(bus === 'nvme' || drive.RotationRate === 0 ? { solid: true } : {}),
        ...(block.about.ReadOnly === true ? { readOnly: true } : {}),
        ejectable:
          isImage ||
          (outside &&
            (drive.Ejectable === true || drive.CanPowerOff === true || drive.Removable === true)),
        health: healthOf(fields(objects[drivePath])),
        parts: safe ? parts : parts.map((part) => ({ ...part, system: true })),
        ...(isImage ? { file } : {}),
      };
    }),
  );
  const order = ['internal', 'external', 'image'];
  return {
    disks: disks.sort(
      (a, b) => order.indexOf(a.place) - order.indexOf(b.place) || a.device.localeCompare(b.device),
    ),
    places,
  };
}

/** The places where the files of a block device are open, as the service tells. */
export const pointsOf = (objects: Properties, block: string): readonly string[] => {
  const points = fields(fields(objects[block])[`${FACE}.Filesystem`]).MountPoints;
  return Array.isArray(points) ? points.map(pathOf).filter(Boolean) : [];
};
