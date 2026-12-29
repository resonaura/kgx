/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Phrase, Said } from '../locale/phrase.js';
import type { Port } from './ports.js';

export type DiskBus = 'nvme' | 'sata' | 'usb' | 'card' | 'optical' | 'virtual' | 'image' | 'page';
export type DiskPlace = 'internal' | 'external' | 'image';
/** What a volume can be made as. */
export const FORMATS = ['btrfs', 'ext4', 'exfat', 'vfat'] as const;
export type DiskFormat = (typeof FORMATS)[number];
export type DiskScheme = 'gpt' | 'dos';

/** What a disk says of itself. All but the state is left out where the disk does not tell. */
export interface DiskHealth {
  readonly state: 'verified' | 'failing' | 'unsupported';
  /** In degrees Celsius. */
  readonly temperature?: number;
  readonly hours?: number;
  readonly starts?: number;
  /** How much of its life is used, in percent. */
  readonly worn?: number;
}

export interface Snapshot {
  readonly id: string;
  readonly name: string;
  /** Left out where nobody can tell. */
  readonly made?: number;
  /** In bytes, where that is known. */
  readonly size?: number;
  readonly path?: string;
}

/** Where files are: a file system, or a part of one that has a name and a place of its own. */
export interface StorageVolume {
  readonly id: string;
  readonly name: string;
  /** `/dev/nvme0n1p2`. */
  readonly device: string;
  /** `btrfs`, `ntfs` and so on; empty where nobody can tell. */
  readonly format: string;
  readonly bytes: number;
  /** In bytes; unknown while it is not open. */
  readonly used?: number;
  readonly free?: number;
  /** Where its files are, while it is open. */
  readonly path?: string;
  readonly uuid?: string;
  /** This system runs from it. */
  readonly system?: boolean;
  readonly encrypted?: boolean;
  /** It opens only with a password. */
  readonly locked?: boolean;
  readonly readOnly?: boolean;
  readonly owners?: boolean;
  /** Left out where the format has none. */
  readonly snapshots?: readonly Snapshot[];
}

/** A part of a disk. A container has several volumes that share its room. */
export interface StoragePart {
  readonly id: string;
  readonly device: string;
  readonly name: string;
  /** Where on the disk it begins; left out where that says nothing. */
  readonly start?: number;
  readonly bytes: number;
  /** What all of its volumes take, where nobody can tell that of each. */
  readonly used?: number;
  readonly format: string;
  readonly volumes: readonly StorageVolume[];
  /** For the system to start from, or for memory: a person has nothing to do with it. */
  readonly inner?: boolean;
  /** This system needs it, also where no volume of it is seen. */
  readonly system?: boolean;
}

export interface StorageDisk {
  readonly id: string;
  readonly name: string;
  readonly device: string;
  readonly bus: DiskBus;
  readonly place: DiskPlace;
  readonly bytes: number;
  readonly scheme?: DiskScheme;
  readonly serial?: string;
  readonly solid?: boolean;
  readonly readOnly?: boolean;
  readonly ejectable: boolean;
  readonly health: DiskHealth;
  readonly parts: readonly StoragePart[];
  /** The file that an image is. */
  readonly file?: string;
}

export interface StorageState {
  readonly disks: readonly StorageDisk[];
  /** It has not looked yet. */
  readonly reading: boolean;
  readonly trouble?: Said;
}

/** One line of what is being done, and how far it is, from 0 to 1. */
export interface StorageNote {
  readonly text: Said;
  readonly share?: number;
}
export interface StorageWatch {
  readonly tell: (note: StorageNote) => void;
  readonly signal: AbortSignal;
}

export interface EraseWish {
  readonly name: string;
  readonly format: DiskFormat;
  /** For a whole disk only. */
  readonly scheme?: DiskScheme;
  /** With it the volume opens only with this. */
  readonly password?: string;
}
/** A part as it is to be. One with an `id` is there already, and keeps what is in it. */
export interface PartWish extends EraseWish {
  readonly id?: string;
  readonly bytes: number;
  /** Where on the disk it is to begin. */
  readonly start: number;
}
export interface ImageWish {
  readonly name: string;
  readonly format: DiskFormat;
  readonly bytes: number;
  /** The path of the file to be. */
  readonly path: string;
  /** The folder whose files go into it. */
  readonly from?: string;
  readonly password?: string;
}

export const USES = [
  'applications',
  'documents',
  'pictures',
  'music',
  'videos',
  'downloads',
  'trash',
  'system',
  'other',
] as const;
export type StorageUse = (typeof USES)[number];
/** What takes the room of a volume. */
export interface StorageReport {
  readonly uses: readonly { readonly use: StorageUse; readonly bytes: number }[];
  /** False where some folders could not be read, or there was no time for all of them. */
  readonly complete: boolean;
}

/**
 * The disks of the computer, for every program that tells of them. What a host cannot do is left
 * out. Each change is checked again by the host: what the window allows is only a courtesy.
 */
export interface StoragePort extends Port<StorageState> {
  readonly refresh: () => Promise<void>;
  readonly mount: (volume: string, password?: string) => Promise<void>;
  readonly unmount: (volume: string) => Promise<void>;
  /** Closes all of the disk and lets it be taken out. An image is only closed. */
  readonly eject: (disk: string) => Promise<void>;
  /** Looks for faults and changes nothing. True where there are none. */
  readonly check: (id: string, watch: StorageWatch) => Promise<boolean>;
  readonly erase?: (id: string, wish: EraseWish, watch: StorageWatch) => Promise<void>;
  readonly partition?: (
    disk: string,
    parts: readonly PartWish[],
    watch: StorageWatch,
  ) => Promise<void>;
  /** Puts what is on one volume in the place of all that is on the other. */
  readonly restore?: (from: string, to: string, watch: StorageWatch) => Promise<void>;
  readonly createImage?: (wish: ImageWish, watch: StorageWatch) => Promise<void>;
  readonly openImage?: (path: string, password?: string) => Promise<void>;
  readonly createSnapshot?: (volume: string, name: string) => Promise<void>;
  readonly removeSnapshots?: (volume: string, snapshots: readonly string[]) => Promise<void>;
  readonly report?: (volume: string, signal: AbortSignal) => Promise<StorageReport>;
}

/** Something that the sidebar shows, with all that it lies in. */
export interface StorageFind {
  readonly disk: StorageDisk;
  readonly part?: StoragePart;
  readonly volume?: StorageVolume;
}

export function findStorage(
  { disks }: Pick<StorageState, 'disks'>,
  id: string | null,
): StorageFind | undefined {
  for (const disk of disks) {
    if (disk.id === id) return { disk };
    for (const part of disk.parts) {
      const volume = part.volumes.find((one) => one.id === id);
      if (volume) return { disk, part, volume };
      if (part.id === id) return { disk, part };
    }
  }
  return undefined;
}

/** The volumes that lie in what was found. */
export const volumesIn = ({ disk, part, volume }: StorageFind): readonly StorageVolume[] =>
  volume ? [volume] : (part?.volumes ?? disk.parts.flatMap(({ volumes }) => volumes));

const holdsSystem = (find: StorageFind): boolean =>
  volumesIn(find).some(({ system }) => system) ||
  (find.part ? [find.part] : find.disk.parts).some(({ system }) => system);

export type StorageDeed = 'erase' | 'partition' | 'unmount' | 'eject' | 'restore';

/** Why something may not be done to a disk; nothing where it may. Hosts ask this too. */
export function whyNot(find: StorageFind, deed: StorageDeed): Phrase | undefined {
  const { disk, part, volume } = find;
  // An inner part belongs to the start of the system as much as the volume that it starts.
  const near = deed === 'partition' ? { disk } : part?.inner ? { disk } : find;
  if (holdsSystem(near))
    return {
      text:
        deed === 'unmount' || deed === 'eject'
          ? 'YuzuOS runs from this disk, so it stays open.'
          : 'YuzuOS runs from this disk, so it cannot be changed from here.',
    };
  if (deed === 'eject')
    return disk.ejectable ? undefined : { text: 'This disk cannot be taken out.' };
  if (deed === 'unmount') return undefined;
  if (disk.readOnly || volume?.readOnly) return { text: 'This disk can only be read.' };
  if (disk.bus === 'page' || disk.bus === 'optical')
    return { text: 'This disk cannot be changed.' };
  return undefined;
}
