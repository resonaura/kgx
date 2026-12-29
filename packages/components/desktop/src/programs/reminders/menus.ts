/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import type { Message } from '../../locale/messages.js';
import { DAY, dayOf, weekdayOf } from '../calendar/time/zone.js';
import { listOf } from './library/change.js';
import { shelfName } from './library/groceries.js';
import {
  SORTS,
  type Priority,
  type Reminder,
  type ReminderList,
  type Sort,
} from './library/types.js';
import type { RemindersSession } from './session.js';

const RULE = 'separator' as const;
export const PRIORITY_NAMES: Readonly<Record<Priority, Message>> = {
  0: 'None',
  1: 'Low',
  2: 'Medium',
  3: 'High',
};
const SORT_NAMES: Readonly<Record<Sort, Message>> = {
  manual: 'Manual',
  due: 'Due Date',
  created: 'Creation Date',
  priority: 'Priority',
  title: 'Title',
};

export const startSearch = (session: RemindersSession): void =>
  session.set({ searching: session.view.state().searching + 1 });

/** Whether something new can be written in what is open. */
export const canAdd = (session: RemindersSession): boolean =>
  session.library.preferences.place !== 'completed';

const chosenOf = (session: RemindersSession): readonly Reminder[] => {
  const { chosen } = session.view.state();
  return session.library.reminders.filter(({ id }) => chosen.includes(id));
};

/** The Saturday that is next, or today when it is one. */
export const weekendOf = (today: number): number => today + ((6 - weekdayOf(today) + 7) % 7) * DAY;

export const dueMenu = (
  session: RemindersSession,
  ids: readonly string[],
): readonly MenuEntry[] => {
  const today = dayOf(session.wall());
  return [
    { label: 'Today', onSelect: () => session.schedule(ids, today) },
    { label: 'Tomorrow', onSelect: () => session.schedule(ids, today + DAY) },
    { label: 'This Weekend', onSelect: () => session.schedule(ids, weekendOf(today)) },
    { label: 'Next Week', onSelect: () => session.schedule(ids, today + 7 * DAY) },
    RULE,
    { label: 'Remove Due Date', onSelect: () => session.clearDue(ids) },
  ];
};

export function reminderMenu(
  session: RemindersSession,
  of: readonly Reminder[],
): readonly MenuEntry[] {
  const [first] = of;
  if (!first) return [];
  const ids = of.map(({ id }) => id);
  const flagged = of.every((one) => one.flagged);
  const done = of.every((one) => one.done !== null);
  const list = listOf(session.library, first.list);
  return [
    {
      label: done ? 'Mark as Incomplete' : 'Mark as Completed',
      onSelect: () => {
        for (const one of of) if ((one.done !== null) === done) session.toggle(one.id);
      },
    },
    {
      label: 'Show Details',
      disabled: of.length > 1,
      onSelect: () => session.set({ about: first.id }),
    },
    RULE,
    { label: 'Due Date', submenu: dueMenu(session, ids) },
    {
      label: flagged ? 'Remove Flag' : 'Flag',
      onSelect: () => session.change(ids, { flagged: !flagged }),
    },
    {
      label: 'Priority',
      submenu: ([0, 1, 2, 3] as const).map((priority) => ({
        label: PRIORITY_NAMES[priority],
        checked: of.every((one) => one.priority === priority),
        onSelect: () => session.change(ids, { priority }),
      })),
    },
    RULE,
    {
      label: 'Move To List',
      submenu: session.library.lists
        .filter(({ rules }) => !rules)
        .map(({ id, name }) => ({
          label: name,
          checked: of.every((one) => one.list === id),
          onSelect: () => session.move(ids, { list: id, section: null, before: null }),
        })),
    },
    ...(list && list.sections.length > 0
      ? [
          {
            label: 'Move to Section',
            submenu: list.sections.map(({ id, name }) => ({
              label: name || (shelfName(id) ?? ''),
              onSelect: () => session.move(ids, { list: list.id, section: id, before: null }),
            })),
          },
        ]
      : []),
    first.parent === null
      ? {
          label: 'Indent',
          disabled: of.length > 1,
          onSelect: () => session.indent(first.id, true),
        }
      : { label: 'Outdent', onSelect: () => session.indent(first.id, false) },
    RULE,
    { label: 'Delete', destructive: true, onSelect: () => session.remove(ids) },
  ];
}

const lookEntries = (session: RemindersSession, list: ReminderList): readonly MenuEntry[] => [
  {
    label: 'As List',
    checked: list.look === 'list',
    onSelect: () => session.look(list.id, { look: 'list' }),
  },
  {
    label: 'As Columns',
    checked: list.look === 'columns',
    disabled: list.rules !== undefined,
    onSelect: () => session.look(list.id, { look: 'columns' }),
  },
  RULE,
  {
    label: 'Sort By',
    submenu: SORTS.map((sort) => ({
      label: SORT_NAMES[sort],
      checked: list.sort === sort,
      onSelect: () => session.look(list.id, { sort }),
    })),
  },
  {
    label: list.showDone ? 'Hide Completed' : 'Show Completed',
    onSelect: () => session.look(list.id, { showDone: !list.showDone }),
  },
];

/** What can be done with a list, from the sidebar or the tools of the window. */
export const listMenu = (
  session: RemindersSession,
  list: ReminderList,
  look = false,
): readonly MenuEntry[] => [
  ...(look ? [...lookEntries(session, list), RULE] : []),
  {
    label: 'Show List Info',
    onSelect: () =>
      session.set({ dialog: { kind: 'list', list: list.id, smart: list.rules !== undefined } }),
  },
  ...(list.rules
    ? []
    : [
        {
          label: 'Add Section',
          onSelect: () =>
            session.set({ dialog: { kind: 'section', list: list.id, section: null } }),
        },
        {
          label: 'Default List',
          checked: session.library.preferences.list === list.id,
          onSelect: () => session.prefer({ list: list.id }),
        },
        { label: 'Clear Completed Reminders', onSelect: () => session.clearDone(list.id) },
      ]),
  ...(session.library.groups.length > 0
    ? [
        {
          label: 'Move to Group',
          submenu: [
            {
              label: 'None',
              checked: list.group === null,
              onSelect: () => session.moveList(list.id, null, null),
            },
            ...session.library.groups.map(({ id, name }) => ({
              label: name,
              checked: list.group === id,
              onSelect: () => session.moveList(list.id, null, id),
            })),
          ],
        },
      ]
    : []),
  RULE,
  {
    label: 'Delete List',
    destructive: true,
    disabled: !list.rules && session.library.lists.filter(({ rules }) => !rules).length < 2,
    onSelect: () => session.set({ dialog: { kind: 'remove-list', list: list.id } }),
  },
];

export const addEntries = (session: RemindersSession): readonly MenuEntry[] => [
  {
    label: 'New List',
    shortcut: '⇧⌘N',
    onSelect: () => session.set({ dialog: { kind: 'list', list: null, smart: false } }),
  },
  {
    label: 'New Smart List',
    onSelect: () => session.set({ dialog: { kind: 'list', list: null, smart: true } }),
  },
  {
    label: 'New Group',
    onSelect: () => session.set({ dialog: { kind: 'group', group: null } }),
  },
];

/** The menus of the program in the bar of the screen. */
export function remindersMenus(session: RemindersSession): readonly BarMenu[] {
  const { preferences } = session.library;
  const list = session.open();
  const chosen = chosenOf(session);
  const go = (label: Message, place: string, shortcut: string): MenuEntry => ({
    label,
    shortcut,
    checked: preferences.place === place,
    onSelect: () => session.go(place),
  });
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'New Reminder',
          shortcut: '⌘N',
          disabled: !canAdd(session),
          onSelect: () => session.set({ adding: '' }),
        },
        {
          label: 'New Section',
          disabled: !list || list.rules !== undefined,
          onSelect: () =>
            list && session.set({ dialog: { kind: 'section', list: list.id, section: null } }),
        },
        RULE,
        ...addEntries(session),
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: '⌘Z', disabled: !session.canUndo(), onSelect: session.undo },
        { label: 'Redo', shortcut: '⇧⌘Z', disabled: !session.canRedo(), onSelect: session.redo },
        RULE,
        ...(chosen.length > 0 ? [...reminderMenu(session, chosen), RULE] : []),
        { label: 'Find…', shortcut: '⌘F', onSelect: () => startSearch(session) },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        go('Today', 'today', '⌘1'),
        go('Scheduled', 'scheduled', '⌘2'),
        go('All', 'all', '⌘3'),
        go('Flagged', 'flagged', '⌘4'),
        go('Completed', 'completed', '⌘5'),
        RULE,
        ...(list ? [...lookEntries(session, list), RULE] : []),
        {
          label: 'Show in Calendar',
          checked: preferences.inCalendar,
          onSelect: () => session.prefer({ inCalendar: !preferences.inCalendar }),
        },
        {
          label: preferences.sidebar ? 'Hide Sidebar' : 'Show Sidebar',
          onSelect: () => session.prefer({ sidebar: !preferences.sidebar }),
        },
      ],
    },
  ];
}
