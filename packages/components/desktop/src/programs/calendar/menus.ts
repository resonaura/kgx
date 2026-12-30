/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import type { CalendarList, CalendarView } from './library/types.js';
import { geoLink } from '../geo.js';
import { nameOf, type CalendarSession } from './session.js';
import type { Occurrence } from './library/occur.js';

const RULE = 'separator' as const;
export const VIEW_NAMES: Readonly<Record<CalendarView, string>> = {
  day: 'By Day',
  '3day': 'By 3 Days',
  week: 'By Week',
  month: 'By Month',
  year: 'By Year',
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

const pasteItem = (session: CalendarSession): MenuEntry => ({
  label: 'Paste',
  shortcut: '⌘V',
  disabled: !session.quick.canPaste(),
  onSelect: () => session.quick.paste(),
});

export function eventMenu(session: CalendarSession, one: Occurrence): readonly MenuEntry[] {
  const fixed = session.isFixed(one.event);
  const { quick } = session;
  const { place } = one.what;
  return [
    {
      label: 'Edit Event…',
      shortcut: '⌘E',
      disabled: fixed,
      onSelect: () => session.open(nameOf(one)),
    },
    {
      label: 'Calendar',
      disabled: fixed,
      submenu: session.store
        .state()
        .lists.filter(({ id }) => !session.sync.isReadOnlyList(id))
        .map(({ id, name }) => ({
          label: name,
          checked: id === one.event.calendar,
          onSelect: () => session.reassign(one, id),
        })),
    },
    ...(place === ''
      ? []
      : [{ label: 'Show in Maps', onSelect: () => session.host.openLink(geoLink(place)) }]),
    RULE,
    { label: 'Cut', shortcut: '⌘X', disabled: fixed, onSelect: () => quick.cut(one) },
    { label: 'Copy', shortcut: '⌘C', onSelect: () => quick.copy(one) },
    pasteItem(session),
    { label: 'Duplicate', shortcut: '⌘D', onSelect: () => quick.again(one) },
    RULE,
    {
      label: 'Delete Event',
      destructive: true,
      disabled: fixed,
      onSelect: () => session.remove(one),
    },
  ];
}

/** What there is to do where no event is. */
export const groundMenu = (session: CalendarSession): readonly MenuEntry[] => [
  { label: 'New Event…', shortcut: '⌘N', onSelect: () => session.create() },
  pasteItem(session),
  RULE,
  { label: 'Go to Today', shortcut: '⌘T', onSelect: () => session.set({ day: session.today() }) },
];

/** The menus of the program in the bar of the screen. */
export function calendarMenus(session: CalendarSession): readonly BarMenu[] {
  const { preferences, lists } = session.store.state();
  const picked = session.named();
  const { quick } = session;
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
        { label: 'Cut', shortcut: '⌘X', disabled: !picked, onSelect: () => quick.cut() },
        { label: 'Copy', shortcut: '⌘C', disabled: !picked, onSelect: () => quick.copy() },
        pasteItem(session),
        { label: 'Duplicate', shortcut: '⌘D', disabled: !picked, onSelect: () => quick.again() },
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
        ...(['day', 'week', 'month', 'year'] as const).map((view, at): MenuEntry => ({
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
        { label: 'Next', shortcut: '⌘→', onSelect: () => session.turn(1) },
        { label: 'Previous', shortcut: '⌘←', onSelect: () => session.turn(-1) },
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
