/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Printer, PrintingState } from '../../core/printing.js';
import type { StorageDisk, StorageState } from '../../core/storage.js';
import { phrase, type Said } from '../../locale/phrase.js';
import { bytes, fact, NOTHING_FOUND, type InfoItem, type InfoTable } from './model.js';

/* What other services of the system know already is told in their words, not asked again. */

const HEALTH = {
  verified: 'Verified',
  failing: 'Failing',
  unsupported: 'Not Supported',
} as const;

const diskFacts = (disk: StorageDisk): InfoItem => {
  const { health } = disk;
  return {
    id: disk.id,
    name: disk.name,
    cells: { size: { bytes: disk.bytes } },
    facts: [
      ...fact('Size', { bytes: disk.bytes }),
      ...fact('Device Name', disk.device),
      ...fact('Protocol', disk.bus.toUpperCase()),
      ...fact('Serial Number', disk.serial),
      ...fact('S.M.A.R.T. Status', phrase(HEALTH[health.state])),
      ...fact(
        'Temperature',
        health.temperature === undefined ? undefined : `${Math.round(health.temperature)} °C`,
      ),
      ...fact('Solid State', disk.solid),
      ...fact('Removable', disk.ejectable),
    ],
  };
};

export function storageTable({ disks }: StorageState): InfoTable {
  const items = disks.flatMap((disk): readonly InfoItem[] => [
    diskFacts(disk),
    ...disk.parts.flatMap(({ volumes }) =>
      volumes.map((volume): InfoItem => ({
        id: volume.id,
        name: volume.name,
        depth: 1,
        cells: {
          free: bytes(volume.free) ?? '—',
          size: { bytes: volume.bytes },
          mount: volume.path ?? '—',
          format: volume.format || '—',
        },
        facts: [
          ...fact('Free Space', bytes(volume.free)),
          ...fact('Size', { bytes: volume.bytes }),
          ...fact('Mount Point', volume.path),
          ...fact('File System', volume.format),
          ...fact('Device Name', volume.device),
          ...fact('Volume UUID', volume.uuid),
          ...fact('Encrypted', volume.encrypted),
          ...fact('Read-Only', volume.readOnly),
        ],
      })),
    ),
  ]);
  if (items.length === 0) return NOTHING_FOUND;
  return {
    columns: [
      { id: 'free', label: 'Free Space', width: 100 },
      { id: 'size', label: 'Size', width: 100 },
      { id: 'mount', label: 'Mount Point', width: 150 },
      { id: 'format', label: 'File System', width: 100 },
    ],
    items,
  };
}

export function printersTable(
  { printers }: PrintingState,
  nameOf: (state: Printer['state']) => Said,
): InfoTable {
  if (printers.length === 0) return NOTHING_FOUND;
  return {
    columns: [
      { id: 'status', label: 'Status', width: 120 },
      { id: 'default', label: 'Default', width: 90 },
    ],
    items: printers.map((printer): InfoItem => ({
      id: printer.id,
      name: printer.name,
      cells: {
        status: nameOf(printer.state),
        default: phrase(printer.standard ? 'Yes' : 'No'),
      },
      facts: [
        ...fact('Status', nameOf(printer.state)),
        ...fact('Default', printer.standard),
        ...fact('Queue Name', printer.id),
        ...fact('Model', printer.model),
        ...fact('Location', printer.place),
        ...fact('URI', printer.address),
        ...fact('Kind', printer.virtual ? phrase('Virtual') : undefined),
      ],
    })),
  };
}
