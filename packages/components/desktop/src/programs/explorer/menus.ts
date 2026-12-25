/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import { groupLabels, type FileGroupKey } from '@kgx/ui';
import type { FileManagerHandle, FileSidebarSection, FileViewMode, MenuEntry } from '@kgx/ui';
import type { FilesSession, TabAct } from './session.js';

const VIEWS: readonly (readonly [FileViewMode, string])[] = [
  ['icons', 'as Icons'],
  ['list', 'as List'],
  ['columns', 'as Columns'],
  ['gallery', 'as Gallery'],
];

const GROUPS: readonly FileGroupKey[] = ['kind', 'modified', 'size', 'tags'];

/** The menus of the file manager in the bar. They speak to the window that was used last. */
export function filesMenus(
  session: FilesSession,
  places: readonly FileSidebarSection[],
  newWindow?: () => void,
): readonly BarMenu[] {
  const wishes = session.wishes.state();
  const item = (
    label: string,
    act: (manager: FileManagerHandle) => void,
    shortcut?: string,
  ): MenuEntry => ({
    label,
    ...(shortcut === undefined ? {} : { shortcut }),
    disabled: session.front === null,
    onSelect: () => {
      const manager = session.front?.manager();
      if (manager) act(manager);
    },
  });
  const show = (label: string, dialog: 'settings' | 'connect', shortcut?: string): MenuEntry => ({
    label,
    ...(shortcut === undefined ? {} : { shortcut }),
    disabled: session.front === null,
    onSelect: () => session.front?.show(dialog),
  });
  const tab = (label: string, act: TabAct, shortcut?: string): MenuEntry => ({
    label,
    ...(shortcut === undefined ? {} : { shortcut }),
    disabled: session.front === null,
    onSelect: () => session.front?.tab(act),
  });
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        ...(newWindow ? [{ label: 'New Window', shortcut: '⌘N', onSelect: newWindow }] : []),
        tab('New Tab', 'new', '⌘T'),
        item('New Folder', ({ commands }) => commands.create('createDirectory'), '⇧⌘N'),
        item('New File', ({ commands }) => commands.create('createFile')),
        'separator',
        item('Open', (manager) => manager.open(), '⌘O'),
        item('Get Info', ({ commands }) => commands.inspect(), '⌘I'),
        item('Rename', ({ commands }) => commands.rename()),
        item('Duplicate', ({ commands }) => commands.apply('duplicate'), '⌘D'),
        item('Compress', ({ commands }) => commands.compress()),
        'separator',
        item('Move to Trash', ({ commands }) => commands.apply('trash'), '⌘⌫'),
        item('Empty Trash…', ({ commands }) => commands.discard('trash'), '⇧⌘⌫'),
        'separator',
        show('Files Settings…', 'settings', '⌘,'),
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        item('Undo', ({ commands }) => commands.undo(), '⌘Z'),
        'separator',
        item('Cut', ({ commands }) => commands.stage('move'), '⌘X'),
        item('Copy', ({ commands }) => commands.stage('copy'), '⌘C'),
        item('Paste', ({ commands }) => commands.paste(), '⌘V'),
        item('Select All', (manager) => manager.chooseAll(), '⌘A'),
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        tab('Next Tab', 'next', '⌃⇥'),
        tab('Previous Tab', 'previous', '⌃⇧⇥'),
        'separator',
        ...VIEWS.map(([mode, label], index): MenuEntry => ({
          label,
          shortcut: `⌘${index + 1}`,
          checked: wishes.mode === mode,
          onSelect: () => session.change({ mode }),
        })),
        'separator',
        {
          label: 'Group By',
          submenu: [undefined, ...GROUPS].map((groupBy) => ({
            label: groupBy === undefined ? 'None' : groupLabels[groupBy],
            checked: wishes.groupBy === groupBy,
            onSelect: () => session.change({ groupBy }),
          })),
        },
        {
          label: 'Larger Icons',
          shortcut: '⌘+',
          disabled: wishes.mode !== 'icons',
          onSelect: () => session.scale(1),
        },
        {
          label: 'Smaller Icons',
          shortcut: '⌘-',
          disabled: wishes.mode !== 'icons',
          onSelect: () => session.scale(-1),
        },
        'separator',
        {
          label: 'Show Path Bar',
          checked: wishes.pathBar,
          onSelect: () => session.change({ pathBar: !wishes.pathBar }),
        },
        {
          label: 'Show Hidden Files',
          shortcut: '⇧⌘.',
          checked: wishes.hidden,
          onSelect: () => session.change({ hidden: !wishes.hidden }),
        },
      ],
    },
    {
      id: 'go',
      label: 'Go',
      items: [
        ...places.flatMap(({ items }, index): readonly MenuEntry[] => [
          ...(index > 0 ? ['separator' as const] : []),
          ...items.map(({ id, label }) => item(label, (manager) => manager.navigate(id))),
        ]),
        'separator',
        show('Connect to Server…', 'connect', '⌘K'),
      ],
    },
  ];
}
