/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import { SECTIONS } from './model.js';
import { SECTION_NAMES } from './names.js';
import type { InfoSession } from './session.js';
import type { Words } from './words.js';

export function infoMenus(session: InfoSession, words: Words): readonly BarMenu[] {
  const { exporting, sidebar, section } = session.view.state();
  const shut = !session.host.save || exporting;
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'Export System Report…',
          shortcut: '⌘S',
          disabled: shut,
          onSelect: () => void session.export('data', words),
        },
        {
          label: 'Export as Plain Text…',
          shortcut: '⇧⌘S',
          disabled: shut,
          onSelect: () => void session.export('text', words),
        },
        'separator',
        { label: 'Refresh Information', shortcut: '⌘R', onSelect: () => session.refresh() },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        {
          label: 'Copy',
          shortcut: '⌘C',
          disabled: !session.item,
          onSelect: () => session.copy(words),
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: sidebar ? 'Hide Sidebar' : 'Show Sidebar',
          shortcut: '⌥⌘S',
          onSelect: () => session.set({ sidebar: !sidebar }),
        },
        'separator',
        ...SECTIONS.map((id) => ({
          label: SECTION_NAMES[id],
          checked: id === section,
          onSelect: () => session.go(id),
        })),
      ],
    },
  ];
}
