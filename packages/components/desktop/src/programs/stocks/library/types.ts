/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { RANGES, type Listing, type Range } from '../market/types.js';

export interface Watchlist {
  readonly id: string;
  readonly name: string;
  readonly symbols: readonly string[];
}

/** What stands in the coloured field of each row. */
export const PILLS = ['price', 'percent', 'cap'] as const;
export type Pill = (typeof PILLS)[number];
export const SORTS = ['manual', 'price', 'percent', 'cap', 'symbol', 'name'] as const;
export type Sort = (typeof SORTS)[number];

export interface StocksPreferences {
  /** The list that is open. */
  readonly list: string;
  /** Null for the news of the market. */
  readonly symbol: string | null;
  readonly range: Range;
  readonly pill: Pill;
  readonly sort: Sort;
  readonly down: boolean;
  readonly sidebar: boolean;
  readonly volume: boolean;
}
export interface StocksLibrary {
  readonly lists: readonly Watchlist[];
  /** The names of the symbols in the lists, to show them before anything is asked. */
  readonly listings: Readonly<Record<string, Listing>>;
  readonly preferences: StocksPreferences;
}

/** The list that is always there. Its name is told in the language of the person. */
export const OWN = 'own';
export const OWN_NAME = 'My Symbols';
export const FIRST_SYMBOLS = [
  '^DJI',
  '^GSPC',
  'AAPL',
  'MSFT',
  'GOOGL',
  'NVDA',
  'AMZN',
  'TSLA',
  'SAP.DE',
  'EURUSD=X',
  'BTC-USD',
] as const;

export const PREFERENCES: StocksPreferences = {
  list: OWN,
  symbol: 'AAPL',
  range: '1D',
  pill: 'percent',
  sort: 'manual',
  down: true,
  sidebar: true,
  volume: true,
};
export const EMPTY_STOCKS: StocksLibrary = {
  lists: [{ id: OWN, name: OWN_NAME, symbols: [] }],
  listings: {},
  preferences: { ...PREFERENCES, symbol: null },
};
export { RANGES };
