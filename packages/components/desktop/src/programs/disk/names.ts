/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DiskBus, DiskScheme, StorageDisk, StorageFind } from '../../core/storage.js';
import type { Message } from '../../locale/messages.js';
import type { Tell } from '../../locale/phrase.js';

const FORMAT_NAMES: Readonly<Record<string, string>> = {
  btrfs: 'Btrfs',
  ext4: 'ext4',
  ext3: 'ext3',
  exfat: 'exFAT',
  vfat: 'FAT32',
  ntfs: 'NTFS',
  xfs: 'XFS',
  swap: 'swap',
  iso9660: 'ISO 9660',
  apfs: 'APFS',
  hfsplus: 'HFS+',
};
export const formatName = (format: string): string => FORMAT_NAMES[format] ?? format;

export const BUSES: Readonly<Record<DiskBus, Message>> = {
  nvme: 'PCI-Express',
  sata: 'SATA',
  usb: 'USB',
  card: 'Card Reader',
  optical: 'Optical Drive',
  virtual: 'Virtual Machine',
  image: 'Disk Image',
  page: 'Browser',
};
export const SCHEMES: Readonly<Record<DiskScheme, Message>> = {
  gpt: 'GUID Partition Map',
  dos: 'Master Boot Record',
};

const placeWord = ({ place }: StorageDisk): Message =>
  place === 'internal' ? 'Internal' : place === 'external' ? 'External' : 'Disk Image';

/** What is written under the name: `External USB Physical Disk`, `Btrfs Volume (Encrypted)`. */
export function kindWords({ disk, part, volume }: StorageFind, t: Tell): string {
  if (volume) {
    const name = formatName(volume.format);
    const kind = name === '' ? t('Volume') : t('{format} Volume', { format: name });
    return volume.encrypted ? `${kind} (${t('Encrypted')})` : kind;
  }
  if (part) {
    const name = formatName(part.format);
    return name === '' ? t('Disk Partition') : t('{format} Partition', { format: name });
  }
  if (disk.bus === 'page') return t('Storage of the Browser');
  if (disk.place === 'image') return t('Disk Image');
  return [t(placeWord(disk)), t(BUSES[disk.bus])].join(' · ');
}

export const nameOf = ({ disk, part, volume }: StorageFind): string =>
  volume?.name ?? part?.name ?? disk.name;
