/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import { DAY } from './time/zone.js';
import type { CalendarList, CalendarView } from './library/types.js';
import { nameOf, type CalendarSession } from './session.js';
import type { Occurrence } from './library/occur.js';

const RULE = 'separator' as const;
export const VIEW_NAMES: Readonly<Record<CalendarView, string>> = {
  day: 'By Day',
  '3day': 'By 3 Days',
  week: 'By Week',
  month: 'By Month',
};

export const startSearch = (session: CalendarSession): void =>
  session.set({ searching: session.view.state().searching + 1 });

export const listMenu = (session: CalendarSession, list: CalendarList): readonly MenuEntry[] => {
  const ext = session.sync.listMeta(list.id);
  if (ext) {
    return [
      { label: 'Sync Now', onSelect: () => void session.sync.syncAccount(ext.account.id) },
      {
        label: 'Manage Accounts…',
        onSelect: () => session.openAccounts(ext.account.provider, 'manage'),
      },
      ...(!ext.remote.readOnly
        ? [
            {
              label: 'New Events Go Here',
              checked: session.store.state().preferences.calendar === list.id,
              onSelect: () => session.prefer({ calendar: list.id }),
            },
          ]
        : []),
      { label: 'Export…', onSelect: () => void session.export(list.id) },
      RULE,
      {
        label: 'Edit…',
        onSelect: () => session.set({ dialog: { kind: 'list', list: list.id } }),
      },
    ];
  }
  return [
    { label: 'Edit…', onSelect: () => session.set({ dialog: { kind: 'list', list: list.id } }) },
    {
      label: 'New Events Go Here',
      checked: session.store.state().preferences.calendar === list.id,
      onSelect: () => session.prefer({ calendar: list.id }),
    },
    { label: 'Export…', onSelect: () => void session.export(list.id) },
    RULE,
    {
      label: 'Delete Calendar…',
      destructive: true,
      disabled: session.store.state().lists.length < 2,
      onSelect: () => session.set({ dialog: { kind: 'remove-list', list: list.id } }),
    },
  ];
};

export const eventMenu = (session: CalendarSession, one: Occurrence): readonly MenuEntry[] => [
  { label: 'Edit Event…', onSelect: () => session.open(nameOf(one)) },
  RULE,
  { label: 'Delete Event', destructive: true, onSelect: () => session.remove(one) },
];

/** The menus of the program in the bar of the screen. */
export function calendarMenus(session: CalendarSession): readonly BarMenu[] {
  const { preferences, lists } = session.store.state();
  const picked = session.named();
  const { day } = session.view.state();
  const step = preferences.view === 'month' ? 30 : preferences.view === 'week' ? 7 : 1;
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'New Event…', shortcut: '⌘N', onSelect: () => session.create() },
        {
          label: 'New Calendar…',
          shortcut: '⇧⌘N',
          onSelect: () => session.set({ dialog: { kind: 'list', list: null } }),
        },
        {
          label: 'Add Account…',
          onSelect: () => session.openAccounts('google', 'add'),
        },
        {
          label: 'New Calendar Subscription…',
          onSelect: () => session.openAccounts('webcal', 'add'),
        },
        RULE,
        { label: 'Import…', onSelect: () => void session.chooseFiles() },
        {
          label: 'Export',
          submenu: lists.map(({ id, name }) => ({
            label: name,
            onSelect: () => void session.export(id),
          })),
        },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: '⌘Z', disabled: !session.canUndo(), onSelect: session.undo },
        { label: 'Redo', shortcut: '⇧⌘Z', disabled: !session.canRedo(), onSelect: session.redo },
        RULE,
        {
          label: 'Edit Event…',
          shortcut: '⌘E',
          disabled: !picked,
          onSelect: () => session.open(),
        },
        { label: 'Delete Event', disabled: !picked, onSelect: () => session.remove() },
        RULE,
        { label: 'Find…', shortcut: '⌘F', onSelect: () => startSearch(session) },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        ...(['day', 'week', 'month'] as const).map((view, at): MenuEntry => ({
          label: VIEW_NAMES[view],
          shortcut: `⌘${at + 1}`,
          checked: preferences.view === view,
          onSelect: () => session.prefer({ view }),
        })),
        RULE,
        {
          label: 'Go to Today',
          shortcut: '⌘T',
          onSelect: () => session.set({ day: session.today() }),
        },
        { label: 'Next', onSelect: () => session.set({ day: day + step * DAY }) },
        { label: 'Previous', onSelect: () => session.set({ day: day - step * DAY }) },
        RULE,
        {
          label: 'Show Calendars',
          checked: preferences.sidebar,
          onSelect: () => session.prefer({ sidebar: !preferences.sidebar }),
        },
        RULE,
        {
          label: 'Refresh Calendars',
          shortcut: '⇧⌘R',
          onSelect: () => void session.refreshCalendars(),
        },
      ],
    },
  ];
}
