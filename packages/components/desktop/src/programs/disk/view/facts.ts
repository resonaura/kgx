/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DiskHealth, StorageFind } from '../../../core/storage.js';
import type { Message } from '../../../locale/messages.js';
import type { Tell } from '../../../locale/phrase.js';
import { BUSES, kindWords, SCHEMES } from '../names.js';

export const HEALTH: Readonly<Record<DiskHealth['state'], Message>> = {
  verified: 'Verified',
  failing: 'Failing',
  unsupported: 'Not Supported',
};

export interface Fact {
  readonly label: Message;
  readonly value: string;
  readonly bad?: boolean;
}

/** What is known of something, without what is not. */
export function factsOf(
  find: StorageFind,
  t: Tell,
  bytes: (value: number | undefined) => string,
  all = false,
): readonly Fact[] {
  const { disk, part, volume } = find;
  const { health } = disk;
  const fact = (label: Message, value: string | undefined, bad = false): readonly Fact[] =>
    value === undefined || value === '' ? [] : [{ label, value, ...(bad ? { bad } : {}) }];
  const yes = (value: boolean): string => t(value ? 'Yes' : 'No');
  const smart = fact('S.M.A.R.T. Status', t(HEALTH[health.state]), health.state === 'failing');
  const disky = [
    ...fact('Connection', t(BUSES[disk.bus])),
    ...fact('Partition Map', disk.scheme && t(SCHEMES[disk.scheme])),
  ];
  const deep = all
    ? [
        ...fact('Disk Name', disk.name),
        ...fact('Serial Number', disk.serial),
        ...fact('Solid State', disk.solid === undefined ? undefined : yes(disk.solid)),
        ...fact(
          'Temperature',
          health.temperature === undefined ? undefined : `${health.temperature} °C`,
        ),
        ...fact('Power On Hours', health.hours?.toString()),
        ...fact('Power Cycles', health.starts?.toString()),
        ...fact('Life Used', health.worn === undefined ? undefined : `${health.worn} %`),
        ...fact('Image File', disk.file),
      ]
    : [];
  if (volume)
    return [
      ...fact('Mount Point', volume.path ?? t(volume.locked ? 'Locked' : 'Not Mounted')),
      ...fact('Type', kindWords(find, t)),
      ...fact('Capacity', bytes(volume.bytes)),
      ...fact(
        'Owners',
        volume.owners === undefined ? undefined : t(volume.owners ? 'Enabled' : 'Disabled'),
      ),
      ...fact('Available', bytes(volume.free)),
      ...disky,
      ...fact('Used', bytes(volume.used)),
      ...fact('Device', volume.device),
      ...fact('Encryption', t(volume.encrypted ? 'Encrypted' : 'Not Encrypted')),
      ...smart,
      ...(all ? fact('Volume UUID', volume.uuid) : []),
      ...(all ? fact('Read Only', yes(volume.readOnly === true)) : []),
      ...deep,
    ];
  if (part)
    return [
      ...fact('Capacity', bytes(part.bytes)),
      ...fact('Type', kindWords(find, t)),
      ...fact('Volumes', String(part.volumes.length)),
      ...fact('Device', part.device),
      ...disky,
      ...smart,
      ...deep,
    ];
  return [
    ...fact('Capacity', bytes(disk.bytes)),
    ...fact(
      'Location',
      t(
        disk.place === 'internal'
          ? 'Internal'
          : disk.place === 'external'
            ? 'External'
            : 'Disk Image',
      ),
    ),
    ...fact('Partitions', String(disk.parts.length)),
    ...disky,
    ...fact('Device', disk.device),
    ...smart,
    ...deep,
  ];
}
