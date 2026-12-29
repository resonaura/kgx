/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import { whyNot, type StorageDeed, type StorageFind } from '../../core/storage.js';
import type { DiskDialog, DiskSession } from './session.js';

const RULE = 'separator' as const;

/** What a host can do at all, and what may be done with this. */
export function mayDo(session: DiskSession, find: StorageFind, deed: StorageDeed): boolean {
  const { storage } = session;
  const able =
    deed === 'erase'
      ? storage.erase
      : deed === 'partition'
        ? storage.partition && !find.part && find.disk.place !== 'image'
        : deed === 'restore'
          ? storage.restore && find.volume?.path !== undefined
          : true;
  return Boolean(able) && whyNot(find, deed) === undefined;
}

const ask =
  (session: DiskSession, kind: 'check' | 'erase' | 'partition' | 'restore' | 'info', id: string) =>
  () => {
    const dialog: DiskDialog = { kind, id };
    session.set({ dialog });
  };

export function deedsMenu(session: DiskSession, find: StorageFind): readonly MenuEntry[] {
  const id = session.idOf(find);
  const { disk, volume } = find;
  const { show, copy } = session.host;
  const path = volume?.path;
  return [
    { label: 'First Aid…', onSelect: ask(session, 'check', id) },
    {
      label: 'Partition…',
      disabled: !mayDo(session, { disk }, 'partition'),
      onSelect: ask(session, 'partition', disk.id),
    },
    {
      label: 'Erase…',
      disabled: !mayDo(session, find, 'erase'),
      onSelect: ask(session, 'erase', id),
    },
    {
      label: 'Restore…',
      disabled: !mayDo(session, find, 'restore'),
      onSelect: ask(session, 'restore', id),
    },
    RULE,
    volume && path !== undefined
      ? {
          label: 'Unmount',
          disabled: !mayDo(session, find, 'unmount'),
          onSelect: () => session.toggleMount(find),
        }
      : { label: 'Mount', disabled: !volume, onSelect: () => session.toggleMount(find) },
    {
      label: 'Eject',
      disabled: !mayDo(session, { disk }, 'eject'),
      onSelect: () => session.attempt(() => session.storage.eject(disk.id)),
    },
    RULE,
    ...(show
      ? [
          {
            label: 'Show in Files',
            disabled: path === undefined,
            onSelect: () => path !== undefined && show(path),
          },
        ]
      : []),
    {
      label: 'Copy Mount Point',
      disabled: path === undefined,
      onSelect: () => path !== undefined && copy(path),
    },
    { label: 'Get Info', onSelect: ask(session, 'info', id) },
  ];
}

export function diskMenus(session: DiskSession): readonly BarMenu[] {
  const { found, storage } = session;
  const { devices, sidebar } = session.view.state();
  const id = found && session.idOf(found);
  const volume = found?.volume;
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'New Image',
          disabled: !storage.createImage || !session.host.dialogs,
          submenu: [
            {
              label: 'Blank Image…',
              shortcut: '⌘N',
              onSelect: () => session.set({ dialog: { kind: 'image' } }),
            },
            {
              label: 'Image from Folder…',
              shortcut: '⇧⌘N',
              onSelect: () => session.attempt(() => session.imageOfFolder()),
            },
          ],
        },
        {
          label: 'Open Disk Image…',
          shortcut: '⌘O',
          disabled: !storage.openImage || !session.host.dialogs,
          onSelect: () => session.attempt(() => session.openImage()),
        },
        RULE,
        {
          label: 'Get Info',
          shortcut: '⌘I',
          disabled: id === undefined,
          onSelect: () => id !== undefined && session.set({ dialog: { kind: 'info', id } }),
        },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        ...(found ? deedsMenu(session, found) : []),
        RULE,
        {
          label: 'Create Snapshot…',
          disabled:
            !storage.createSnapshot || volume?.snapshots === undefined || volume.path === undefined,
          onSelect: () => volume && session.set({ dialog: { kind: 'snapshot', id: volume.id } }),
        },
      ],
    },
    { id: 'view', label: 'View', items: viewMenu(session, devices, sidebar) },
  ];
}

export const viewMenu = (
  session: DiskSession,
  devices: boolean,
  sidebar: boolean,
): readonly MenuEntry[] => [
  {
    label: 'Show Only Volumes',
    shortcut: '⌘1',
    checked: !devices,
    onSelect: () => session.set({ devices: false }),
  },
  {
    label: 'Show All Devices',
    shortcut: '⌘2',
    checked: devices,
    onSelect: () => session.set({ devices: true }),
  },
  RULE,
  {
    label: sidebar ? 'Hide Sidebar' : 'Show Sidebar',
    shortcut: '⌥⌘S',
    onSelect: () => session.set({ sidebar: !sidebar }),
  },
  { label: 'Refresh', shortcut: '⌘R', onSelect: () => session.refresh() },
];
