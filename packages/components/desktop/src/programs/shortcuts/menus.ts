/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import type { Shortcut } from './library/types.js';
import type { ShortcutsSession } from './session.js';

export function folderMenu(session: ShortcutsSession, shortcut: Shortcut): readonly MenuEntry[] {
  return [
    {
      label: 'No Folder',
      checked: shortcut.folder === undefined,
      onSelect: () => session.file(shortcut.id, null),
    },
    'separator',
    ...session.library.folders.map(({ id, name }): MenuEntry => ({
      label: name,
      checked: shortcut.folder === id,
      onSelect: () => session.file(shortcut.id, id),
    })),
    {
      label: 'New Folder…',
      onSelect: () => session.set({ dialog: { kind: 'folder', folder: null, move: shortcut.id } }),
    },
  ];
}

/** What can be done with a shortcut that is pressed with the other button. */
export function shortcutMenu(session: ShortcutsSession, shortcut: Shortcut): readonly MenuEntry[] {
  const { id, menuBar, quickAction, dock } = shortcut;
  const runs = session.isRunning(id);
  return [
    { label: runs ? 'Stop' : 'Run', onSelect: () => session.toggle(id) },
    { label: 'Edit', onSelect: () => session.open(id) },
    'separator',
    { label: 'Rename…', onSelect: () => session.set({ dialog: { kind: 'rename', shortcut: id } }) },
    {
      label: 'Icon and Colour…',
      onSelect: () => session.set({ dialog: { kind: 'look', shortcut: id } }),
    },
    { label: 'Duplicate', onSelect: () => session.duplicate(id) },
    { label: 'Move to Folder', submenu: folderMenu(session, shortcut) },
    'separator',
    {
      label: 'Pin in Menu Bar',
      checked: menuBar,
      onSelect: () => session.change(id, { menuBar: !menuBar }),
    },
    {
      label: 'Use as Quick Action',
      checked: quickAction,
      onSelect: () => session.change(id, { quickAction: !quickAction }),
    },
    {
      label: 'Add to Dock',
      checked: dock === true,
      onSelect: () => session.dock(id, dock !== true),
    },
    'separator',
    { label: 'Export…', onSelect: () => void session.export(id) },
    {
      label: 'Delete…',
      destructive: true,
      onSelect: () => session.set({ dialog: { kind: 'remove', shortcut: id } }),
    },
  ];
}

/** The menus of the program. */
export function shortcutsMenus(session: ShortcutsSession): readonly BarMenu[] {
  const { open, chosen, place, panel } = session.view.state();
  const shortcut = session.shortcut(open ?? chosen);
  const id = shortcut?.id;
  const go = (label: string, to: typeof place, key: number): BarMenu['items'][number] => ({
    label,
    shortcut: `⌘${key}`,
    checked: open === null && place === to,
    onSelect: () => session.go(to),
  });
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'New Shortcut', shortcut: '⌘N', onSelect: () => void session.create() },
        {
          label: 'New Folder…',
          shortcut: '⇧⌘N',
          onSelect: () => session.set({ dialog: { kind: 'folder', folder: null } }),
        },
        {
          label: 'New Automation…',
          onSelect: () => session.set({ dialog: { kind: 'automation', automation: null } }),
        },
        'separator',
        { label: 'Import…', shortcut: '⌘O', onSelect: () => void session.import() },
        {
          label: 'Export…',
          disabled: id === undefined,
          onSelect: () => void (id && session.export(id)),
        },
        'separator',
        { label: 'Settings…', onSelect: () => session.set({ dialog: { kind: 'settings' } }) },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        {
          label: 'Undo',
          shortcut: '⌘Z',
          disabled: !session.canUndo,
          onSelect: () => session.undo(),
        },
        {
          label: 'Redo',
          shortcut: '⇧⌘Z',
          disabled: !session.canRedo,
          onSelect: () => session.redo(),
        },
        'separator',
        {
          label: 'Duplicate',
          shortcut: '⌘D',
          disabled: id === undefined,
          onSelect: () => id && session.duplicate(id),
        },
        {
          label: 'Delete…',
          disabled: id === undefined,
          onSelect: () => id && session.set({ dialog: { kind: 'remove', shortcut: id } }),
        },
        'separator',
        {
          label: 'Find…',
          shortcut: '⌘F',
          onSelect: () =>
            session.set({ open: null, searching: session.view.state().searching + 1 }),
        },
      ],
    },
    {
      id: 'shortcut',
      label: 'Shortcut',
      items: [
        {
          label: id && session.isRunning(id) ? 'Stop' : 'Run',
          shortcut: '⌘R',
          disabled: id === undefined,
          onSelect: () => id && session.toggle(id),
        },
        {
          label: 'Edit',
          disabled: id === undefined || open !== null,
          onSelect: () => id && session.open(id),
        },
        'separator',
        {
          label: 'Rename…',
          disabled: id === undefined,
          onSelect: () => id && session.set({ dialog: { kind: 'rename', shortcut: id } }),
        },
        {
          label: 'Pin in Menu Bar',
          checked: shortcut?.menuBar === true,
          disabled: id === undefined,
          onSelect: () => shortcut && session.change(shortcut.id, { menuBar: !shortcut.menuBar }),
        },
        {
          label: 'Use as Quick Action',
          checked: shortcut?.quickAction === true,
          disabled: id === undefined,
          onSelect: () =>
            shortcut && session.change(shortcut.id, { quickAction: !shortcut.quickAction }),
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        go('All Shortcuts', 'all', 1),
        go('Automations', 'automations', 2),
        go('Gallery', 'gallery', 3),
        go('Run History', 'runs', 4),
        'separator',
        {
          label: 'Action Library',
          checked: panel === 'actions',
          disabled: open === null,
          onSelect: () => session.set({ panel: 'actions' }),
        },
        {
          label: 'Shortcut Details',
          checked: panel === 'details',
          disabled: open === null,
          onSelect: () => session.set({ panel: 'details' }),
        },
      ],
    },
  ];
}
