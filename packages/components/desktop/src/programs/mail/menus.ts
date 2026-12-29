/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import { plainAddress, shownName } from './library/people.js';
import {
  CATEGORIES,
  FILTERS,
  FLAGS,
  SORTS,
  type Mailbox,
  type Message,
  type MailLibrary,
} from './library/types.js';
import { hasCategories, placeOf, roleOf } from './library/view.js';
import { tomorrow, tonight } from './library/words.js';
import { CATEGORY_NAMES, FILTER_NAMES, FLAG_NAMES, ROLE_NAMES, SORT_NAMES } from './names.js';
import type { Composer } from './composer.js';
import type { MailSession } from './session.js';

const RULE = 'separator' as const;
const HOUR = 3_600_000;

export const startSearch = (session: MailSession): void =>
  session.set({ searching: session.view.state().searching + 1 });

const idsOf = (of: readonly Message[]): readonly string[] => of.map(({ id }) => id);

/** When a message is to come back, or to go out. */
const timesMenu = (now: number, choose: (at: number) => void): readonly MenuEntry[] => {
  const evening = tonight(now);
  return [
    ...(evening === null ? [] : [{ label: 'Tonight', onSelect: () => choose(evening) }]),
    { label: 'Tomorrow', onSelect: () => choose(tomorrow(now)) },
  ];
};

export const remindMenu = (session: MailSession, ids: readonly string[]): readonly MenuEntry[] => {
  const waits = session.library.messages.some(
    ({ id, remind }) => ids.includes(id) && remind !== null,
  );
  return [
    {
      label: 'Remind Me in 1 Hour',
      onSelect: () => session.remind(ids, session.now() + HOUR),
    },
    ...timesMenu(session.now(), (at) => session.remind(ids, at)),
    { label: 'Remind Me Later…', onSelect: () => session.set({ dialog: { kind: 'remind', ids } }) },
    ...(waits
      ? [RULE, { label: 'Clear Reminder', onSelect: () => session.remind(ids, null) } as const]
      : []),
  ];
};

export const sendMenu = (session: MailSession, composer: Composer): readonly MenuEntry[] => {
  const now = session.now();
  const evening = tonight(now);
  return [
    { label: 'Send Now', onSelect: () => void composer.send(null) },
    ...(evening === null
      ? []
      : [{ label: 'Send Tonight', onSelect: () => void composer.send(evening) }]),
    { label: 'Send Tomorrow Morning', onSelect: () => void composer.send(tomorrow(now)) },
    RULE,
    { label: 'Send Later…', onSelect: () => composer.set({ ask: 'later' }) },
  ];
};

export const flagMenu = (session: MailSession, of: readonly Message[]): readonly MenuEntry[] => {
  const ids = idsOf(of);
  return [
    ...FLAGS.map((flag) => ({
      label: FLAG_NAMES[flag],
      checked: of.length > 0 && of.every((one) => one.flag === flag),
      onSelect: () => session.flag(ids, flag),
    })),
    RULE,
    {
      label: 'Clear Flag',
      disabled: of.every(({ flag }) => flag === null),
      onSelect: () => session.flag(ids, null),
    },
  ];
};

/** The mailboxes that something can be moved to, by account. */
export function moveMenu(session: MailSession, ids: readonly string[]): readonly MenuEntry[] {
  const { accounts, mailboxes } = session.library;
  const itemsOf = (account: string, parent: string | null, deep: number): readonly MenuEntry[] =>
    mailboxes
      .filter((box) => box.account === account && box.parent === parent && box.role !== 'drafts')
      .flatMap((box) => [
        {
          label: `${'   '.repeat(deep)}${box.role ? ROLE_NAMES[box.role] : box.name}`,
          onSelect: () => session.move(ids, box.id),
        },
        ...itemsOf(account, box.id, deep + 1),
      ]);
  const [only, ...others] = accounts;
  if (only && others.length === 0) return itemsOf(only.id, null, 0);
  return accounts.map(({ id, name }) => ({ label: name, submenu: itemsOf(id, null, 0) }));
}

export function messageMenu(session: MailSession, of: readonly Message[]): readonly MenuEntry[] {
  const [first] = of;
  if (!first) return [];
  const ids = idsOf(of);
  const unread = of.some(({ read }) => !read);
  const junk = of.every((one) => session.role(one) === 'junk');
  const role = session.role(first);
  const vip = session.isVip(first.from);
  if (first.due !== null)
    return [
      { label: 'Edit Message', onSelect: () => void session.post.hold(first.id) },
      { label: 'Send Now', onSelect: () => session.post.schedule(first.id, session.now()) },
      {
        label: 'Send Later…',
        onSelect: () => session.set({ dialog: { kind: 'when', id: first.id } }),
      },
      RULE,
      { label: 'Delete', destructive: true, onSelect: () => session.forget(ids) },
    ];
  if (role === 'drafts')
    return [
      { label: 'Edit Message', onSelect: () => void session.desk.edit(first.id) },
      RULE,
      { label: 'Delete', destructive: true, onSelect: () => session.forget(ids) },
    ];
  return [
    { label: 'Reply', onSelect: () => void session.desk.answer(first, 'answer') },
    { label: 'Reply All', onSelect: () => void session.desk.answer(first, 'all') },
    { label: 'Forward', onSelect: () => void session.desk.answer(first, 'forward') },
    RULE,
    {
      label: unread ? 'Mark as Read' : 'Mark as Unread',
      onSelect: () => session.mark(ids, unread),
    },
    { label: 'Flag', submenu: flagMenu(session, of) },
    { label: 'Remind Me', submenu: remindMenu(session, ids) },
    ...(placeOf(session.library.preferences.place).kind === 'gathered' &&
    session.library.preferences.place === 'follow'
      ? [{ label: 'Ignore Follow Up', onSelect: () => session.settle(ids) }]
      : []),
    RULE,
    { label: 'Move to', submenu: moveMenu(session, ids) },
    ...(role === 'archive'
      ? [{ label: 'Move to Inbox', onSelect: () => session.move(ids, 'inbox') }]
      : [{ label: 'Archive', onSelect: () => session.move(ids, 'archive') }]),
    junk
      ? { label: 'Not Junk', onSelect: () => session.junk(ids, false) }
      : { label: 'Move to Junk', onSelect: () => session.junk(ids, true) },
    RULE,
    {
      label: 'Categorise Sender',
      submenu: [
        ...CATEGORIES.map((category) => ({
          label: CATEGORY_NAMES[category],
          checked: first.category === category,
          onSelect: () => session.sortSender(first.from.address, category),
        })),
        RULE,
        {
          label: 'Automatically Categorise',
          onSelect: () => session.sortSender(first.from.address, null),
        },
      ],
    },
    {
      label: vip ? 'Remove from VIPs' : 'Add to VIPs',
      onSelect: () => session.toggleVip(first.from),
    },
    {
      label: session.isBlocked(first.from) ? 'Unblock Contact' : 'Block Contact',
      onSelect: () => session.block(first.from),
    },
    RULE,
    { label: 'Delete', destructive: true, onSelect: () => session.trash(ids) },
  ];
}

export function mailboxMenu(session: MailSession, box: Mailbox): readonly MenuEntry[] {
  const { role, account, id } = box;
  const inside = (): readonly string[] =>
    session.library.messages.flatMap((one) => (one.mailbox === id ? [one.id] : []));
  return [
    {
      label: 'New Mailbox…',
      onSelect: () => session.set({ dialog: { kind: 'folder', mailbox: null, account } }),
    },
    { label: 'Mark All Messages as Read', onSelect: () => session.mark(inside(), true) },
    ...(role === 'trash' || role === 'junk'
      ? [
          {
            label: role === 'trash' ? 'Erase Deleted Items…' : 'Erase Junk Mail…',
            destructive: true,
            onSelect: () => session.set({ dialog: { kind: 'empty', role } }),
          } as const,
        ]
      : []),
    ...(role === null
      ? [
          RULE,
          {
            label: 'Rename…',
            onSelect: () => session.set({ dialog: { kind: 'folder', mailbox: id, account } }),
          } as const,
          {
            label: 'Delete Mailbox…',
            destructive: true,
            onSelect: () => session.set({ dialog: { kind: 'remove-folder', mailbox: id } }),
          } as const,
        ]
      : []),
  ];
}

export const filterMenu = (session: MailSession): readonly MenuEntry[] => {
  const { filters } = session.library.preferences;
  return FILTERS.map((filter) => {
    const on = filters.includes(filter);
    return {
      label: FILTER_NAMES[filter],
      checked: on,
      onSelect: () =>
        session.prefer({
          filters: on ? filters.filter((one) => one !== filter) : [...filters, filter],
        }),
    };
  });
};

export const viewMenu = (session: MailSession): readonly MenuEntry[] => {
  const { preferences } = session.library;
  const { sort, up, threads, categories, place } = preferences;
  const inbox = hasCategories(
    { ...session.library, preferences: { ...preferences, categories: true } },
    place,
  );
  return [
    {
      label: 'Sort By',
      submenu: [
        ...SORTS.map((one) => ({
          label: SORT_NAMES[one],
          checked: sort === one,
          onSelect: () => session.prefer({ sort: one }),
        })),
        RULE,
        { label: 'Ascending', checked: up, onSelect: () => session.prefer({ up: true }) },
        { label: 'Descending', checked: !up, onSelect: () => session.prefer({ up: false }) },
      ],
    },
    { label: 'Filter', submenu: filterMenu(session) },
    RULE,
    {
      label: 'Organise by Conversation',
      checked: threads,
      onSelect: () => session.prefer({ threads: !threads }),
    },
    {
      label: 'Show Categories',
      checked: categories,
      disabled: !inbox,
      onSelect: () => session.prefer({ categories: !categories }),
    },
  ];
};

const writes = (library: MailLibrary, message: Message | undefined): boolean =>
  message !== undefined && roleOf(library, message.mailbox) !== 'drafts';

/** What the bar of the system shows for Mail. */
export function mailMenus(session: MailSession, newWindow: () => void): readonly BarMenu[] {
  const { library } = session;
  const { preferences } = library;
  const current = session.current();
  const picked = session.picked();
  const ids = idsOf(picked);
  const none = picked.length === 0;
  const answer = (way: 'answer' | 'all' | 'forward') => ({
    disabled: !writes(library, current),
    onSelect: () => current && void session.desk.answer(current, way),
  });
  const unread = picked.some(({ read }) => !read);
  const { zoom } = session.view.state();
  const vip = current && session.isVip(current.from);
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'New Message', shortcut: '⌘N', onSelect: () => void session.desk.write() },
        { label: 'New Window', shortcut: '⌥⌘N', onSelect: newWindow },
        RULE,
        {
          label: 'Save Attachments…',
          disabled: !current || current.attachments.length === 0,
          onSelect: () => current && void session.save(current),
        },
        {
          label: 'Print…',
          shortcut: '⌘P',
          disabled: !current || !session.host.print,
          onSelect: () => current && session.print(current),
        },
        RULE,
        {
          label: 'Settings…',
          shortcut: '⌘,',
          onSelect: () => session.set({ settings: 'general' }),
        },
        { label: 'Accounts…', onSelect: () => session.set({ settings: 'accounts' }) },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        {
          label: 'Undo',
          shortcut: '⌘Z',
          disabled: !session.canUndo(),
          onSelect: () => session.undo(),
        },
        {
          label: 'Redo',
          shortcut: '⇧⌘Z',
          disabled: !session.canRedo(),
          onSelect: () => session.redo(),
        },
        RULE,
        {
          label: 'Select All',
          shortcut: '⌘A',
          onSelect: () => session.set({ chosen: session.rows().map(({ id }) => id) }),
        },
        { label: 'Mailbox Search', shortcut: '⌘F', onSelect: () => startSearch(session) },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        ...viewMenu(session),
        RULE,
        {
          label: preferences.sidebar ? 'Hide Sidebar' : 'Show Sidebar',
          shortcut: '⌃⌘S',
          onSelect: () => session.prefer({ sidebar: !preferences.sidebar }),
        },
        RULE,
        {
          label: 'Zoom In',
          shortcut: '⌘+',
          onSelect: () => session.set({ zoom: Math.min(3, zoom * 1.15) }),
        },
        {
          label: 'Zoom Out',
          shortcut: '⌘-',
          onSelect: () => session.set({ zoom: Math.max(0.5, zoom / 1.15) }),
        },
        { label: 'Actual Size', shortcut: '⌘0', onSelect: () => session.set({ zoom: 1 }) },
      ],
    },
    {
      id: 'mailbox',
      label: 'Mailbox',
      items: [
        { label: 'Get All New Mail', shortcut: '⇧⌘N', onSelect: () => void session.fetcher.all() },
        RULE,
        {
          label: 'New Mailbox…',
          disabled: library.accounts.length === 0,
          onSelect: () => {
            const [account] = library.accounts;
            if (account)
              session.set({ dialog: { kind: 'folder', mailbox: null, account: account.id } });
          },
        },
        {
          label: 'New Smart Mailbox…',
          onSelect: () => session.set({ dialog: { kind: 'smart', mailbox: null } }),
        },
        RULE,
        {
          label: 'Erase Deleted Items…',
          onSelect: () => session.set({ dialog: { kind: 'empty', role: 'trash' } }),
        },
        {
          label: 'Erase Junk Mail…',
          onSelect: () => session.set({ dialog: { kind: 'empty', role: 'junk' } }),
        },
      ],
    },
    {
      id: 'message',
      label: 'Message',
      items: [
        { label: 'Reply', shortcut: '⌘R', ...answer('answer') },
        { label: 'Reply All', shortcut: '⇧⌘R', ...answer('all') },
        { label: 'Forward', shortcut: '⇧⌘F', ...answer('forward') },
        RULE,
        {
          label: unread || none ? 'Mark as Read' : 'Mark as Unread',
          shortcut: '⇧⌘U',
          disabled: none,
          onSelect: () => session.mark(ids, unread),
        },
        { label: 'Flag', disabled: none, submenu: flagMenu(session, picked) },
        { label: 'Remind Me', disabled: none, submenu: remindMenu(session, ids) },
        RULE,
        {
          label: 'Archive',
          shortcut: '⌃⌘A',
          disabled: none,
          onSelect: () => session.move(ids, 'archive'),
        },
        {
          label: 'Move to Junk',
          shortcut: '⇧⌘J',
          disabled: none,
          onSelect: () => session.junk(ids, true),
        },
        { label: 'Move to', disabled: none, submenu: moveMenu(session, ids) },
        RULE,
        {
          label: vip ? 'Remove from VIPs' : 'Add to VIPs',
          disabled: !current,
          onSelect: () => current && session.toggleVip(current.from),
        },
        {
          label: 'Add Rule…',
          onSelect: () => session.set({ settings: 'rules', dialog: { kind: 'rule', rule: null } }),
        },
      ],
    },
  ];
}

/** What can be meant by what is typed into the search. */
export function searchHints(session: MailSession, typed: string) {
  const value = typed.trim();
  const { library } = session;
  if (value === '')
    return {
      words: [],
      people: [],
      tokens: [
        { what: 'unread', how: 'is', value: '' },
        { what: 'flagged', how: 'is', value: '' },
        { what: 'attachment', how: 'is', value: '' },
        { what: 'date', how: 'newer', value: '1' },
        { what: 'date', how: 'newer', value: '7' },
        { what: 'date', how: 'newer', value: '30' },
      ] as const,
    };
  const low = value.toLowerCase();
  const people = new Map(
    library.messages
      .flatMap(({ from }) => from)
      .filter((one) => `${one.name} ${one.address}`.toLowerCase().includes(low))
      .map((one) => [plainAddress(one.address), one]),
  );
  return {
    words: [
      { what: 'subject', how: 'has', value },
      { what: 'from', how: 'has', value },
      { what: 'to', how: 'has', value },
    ] as const,
    people: [...people.values()]
      .slice(0, 4)
      .map((one) => ({ name: shownName(one), address: one.address })),
    tokens: [],
  };
}
