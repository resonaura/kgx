/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import { OWN, PILLS, SORTS } from './library/types.js';
import { RANGES, type Listing } from './market/types.js';
import { PILL_NAMES, RANGE_NAMES, SORT_NAMES } from './names.js';
import type { StocksSession } from './session.js';

const RULE = 'separator' as const;

export const startSearch = (session: StocksSession): void =>
  session.set({ searching: session.view.state().searching + 1 });

/** The lists that a symbol is in, each to be turned on and off. */
export const inLists = (session: StocksSession, listing: Listing): readonly MenuEntry[] => [
  ...session.library.lists.map(({ id, name }) => ({
    label: name,
    checked: session.has(listing.symbol, id),
    onSelect: () => session.toggle(listing, id),
  })),
  RULE,
  {
    label: 'New Watchlist…',
    onSelect: () => session.set({ dialog: { kind: 'list', list: null, add: listing } }),
  },
];

export function symbolMenu(session: StocksSession, listing: Listing): readonly MenuEntry[] {
  const { symbol } = listing;
  const { symbols } = session.list;
  const shown = session.shown();
  const at = shown.indexOf(symbol);
  return [
    { label: 'Add to Watchlist', submenu: inLists(session, listing) },
    { label: 'Copy Symbol', onSelect: () => session.host.copy(symbol) },
    ...(symbols.includes(symbol)
      ? [
          RULE,
          {
            label: 'Move Up',
            disabled: at <= 0,
            onSelect: () => session.move(symbol, shown[at - 1] ?? null),
          },
          {
            label: 'Move Down',
            disabled: at === shown.length - 1,
            onSelect: () => session.move(symbol, shown[at + 2] ?? null),
          },
          RULE,
          {
            label: 'Remove from Watchlist',
            destructive: true,
            onSelect: () => session.remove(symbol),
          },
        ]
      : []),
  ];
}

export const sortMenu = (session: StocksSession): readonly MenuEntry[] => {
  const { sort, down } = session.library.preferences;
  return [
    ...SORTS.map((one) => ({
      label: SORT_NAMES[one],
      checked: sort === one,
      onSelect: () => session.sort(one, one !== 'symbol' && one !== 'name'),
    })),
    RULE,
    {
      label: 'Ascending',
      checked: sort !== 'manual' && !down,
      disabled: sort === 'manual',
      onSelect: () => session.sort(sort, false),
    },
    {
      label: 'Descending',
      checked: sort !== 'manual' && down,
      disabled: sort === 'manual',
      onSelect: () => session.sort(sort, true),
    },
  ];
};

export const listsMenu = (session: StocksSession): readonly MenuEntry[] => {
  const { lists } = session.library;
  const { id } = session.list;
  return [
    ...lists.map((one) => ({
      label: one.name,
      checked: one.id === id,
      onSelect: () => session.prefer({ list: one.id }),
    })),
    RULE,
    {
      label: 'New Watchlist…',
      shortcut: '⇧⌘N',
      onSelect: () => session.set({ dialog: { kind: 'list', list: null } }),
    },
    {
      label: 'Rename Watchlist…',
      onSelect: () => session.set({ dialog: { kind: 'list', list: id } }),
    },
    { label: 'Manage Watchlists…', onSelect: () => session.set({ dialog: { kind: 'lists' } }) },
    {
      label: 'Delete Watchlist',
      destructive: true,
      disabled: id === OWN,
      onSelect: () => session.set({ dialog: { kind: 'remove-list', list: id } }),
    },
    RULE,
    { label: 'Sort Watchlist By', submenu: sortMenu(session) },
    { label: 'Watchlist Shows', submenu: pillMenu(session) },
  ];
};
const pillMenu = (session: StocksSession): readonly MenuEntry[] =>
  PILLS.map((pill) => ({
    label: PILL_NAMES[pill],
    checked: session.library.preferences.pill === pill,
    onSelect: () => session.prefer({ pill }),
  }));

/** The menus of the program in the bar of the screen. */
export function stocksMenus(session: StocksSession): readonly BarMenu[] {
  const { preferences } = session.library;
  const { symbol } = preferences;
  const listing = symbol === null ? undefined : session.listing(symbol);
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'New Watchlist…',
          shortcut: '⇧⌘N',
          onSelect: () => session.set({ dialog: { kind: 'list', list: null } }),
        },
        {
          label: 'Manage Watchlists…',
          onSelect: () => session.set({ dialog: { kind: 'lists' } }),
        },
        RULE,
        {
          label: 'Prices…',
          shortcut: '⌘,',
          onSelect: () => session.set({ dialog: { kind: 'settings' } }),
        },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        ...(listing ? [...symbolMenu(session, listing), RULE] : []),
        { label: 'Find…', shortcut: '⌘F', onSelect: () => startSearch(session) },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        {
          label: 'Business News',
          shortcut: '⌘1',
          checked: symbol === null,
          onSelect: () => session.open(null),
        },
        { label: 'Watchlist', submenu: listsMenu(session) },
        { label: 'Show Next Watchlist', shortcut: '⌘]', onSelect: () => session.turnList(1) },
        {
          label: 'Show Previous Watchlist',
          shortcut: '⌘[',
          onSelect: () => session.turnList(-1),
        },
        RULE,
        {
          label: 'Time Range',
          submenu: RANGES.map((range) => ({
            label: RANGE_NAMES[range][1],
            checked: preferences.range === range,
            onSelect: () => session.range(range),
          })),
        },
        {
          label: 'Show Volume',
          checked: preferences.volume,
          onSelect: () => session.prefer({ volume: !preferences.volume }),
        },
        RULE,
        { label: 'Refresh', shortcut: '⌘R', onSelect: () => session.live.refresh() },
        {
          label: preferences.sidebar ? 'Hide Sidebar' : 'Show Sidebar',
          onSelect: () => session.prefer({ sidebar: !preferences.sidebar }),
        },
      ],
    },
  ];
}
