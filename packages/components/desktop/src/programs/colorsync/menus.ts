/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import { TAB_NAMES } from './names.js';
import { TABS, type ColorSession } from './session.js';

export function colorMenus(session: ColorSession): readonly BarMenu[] {
  const { tab, plot, held, aid } = session.view.state();
  const { shown, host } = session;
  const looking = tab === 'profiles' && shown !== undefined;
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'Add Profile…',
          shortcut: '⌘O',
          disabled: !host.choose,
          onSelect: () => session.attempt(() => session.add()),
        },
        {
          label: 'Export Profile…',
          shortcut: '⌘S',
          disabled: !host.save || !looking,
          onSelect: () => shown && session.attempt(() => session.export(shown)),
        },
        {
          label: 'Remove Profile',
          disabled: !looking || shown.locked,
          onSelect: () => shown && session.attempt(() => session.remove(shown)),
        },
        'separator',
        {
          label: 'Verify',
          disabled: aid?.done === false,
          onSelect: () => {
            session.set({ tab: 'aid' });
            session.attempt(() => session.aid('verify'));
          },
        },
        {
          label: 'Repair',
          disabled: aid?.done === false,
          onSelect: () => {
            session.set({ tab: 'aid' });
            session.attempt(() => session.aid('repair'));
          },
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        ...TABS.map((id, at) => ({
          label: TAB_NAMES[id],
          shortcut: `⌘${at + 1}`,
          checked: id === tab,
          onSelect: () => session.set({ tab: id }),
        })),
        'separator',
        {
          label: 'L*a*b*',
          checked: plot === 'lab',
          disabled: !looking,
          onSelect: () => session.set({ plot: 'lab' }),
        },
        {
          label: 'Yxy',
          checked: plot === 'xyy',
          disabled: !looking,
          onSelect: () => session.set({ plot: 'xyy' }),
        },
        'separator',
        {
          label: 'Hold for Comparison',
          disabled: !looking,
          onSelect: () => session.set({ held: shown?.id ?? null }),
        },
        {
          label: 'Clear Comparison',
          disabled: held === null,
          onSelect: () => session.set({ held: null }),
        },
      ],
    },
  ];
}
