/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import { PAGE_NAMES } from './names.js';
import { PAGES, type UtilitySession } from './session.js';

export function utilityMenus(session: UtilitySession): readonly BarMenu[] {
  const { page, sidebar } = session.look.state();
  const { on } = session.settings.state();
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'Import Preferences…', onSelect: () => void session.import() },
        { label: 'Export Preferences…', onSelect: () => void session.export() },
        'separator',
        {
          label: on ? 'Turn VoiceOver Off' : 'Turn VoiceOver On',
          shortcut: '⌘F5',
          onSelect: session.settings.toggle,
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
          onSelect: session.fold,
        },
        'separator',
        ...PAGES.map((one) => ({
          label: PAGE_NAMES[one],
          checked: one === page,
          onSelect: () => session.go(one),
        })),
      ],
    },
  ];
}
