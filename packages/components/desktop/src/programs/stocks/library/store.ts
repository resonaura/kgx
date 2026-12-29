/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '../../../core/ports.js';
import { keepText, type Kept } from '../../keep/kept.js';
import { SAMPLES } from '../market/listings.js';
import { RANGES, type Listing } from '../market/types.js';
import {
  EMPTY_STOCKS,
  FIRST_SYMBOLS,
  OWN,
  OWN_NAME,
  PILLS,
  PREFERENCES,
  SORTS,
  type StocksLibrary,
  type Watchlist,
} from './types.js';

export type StocksStore = Kept<StocksLibrary>;
type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const SYMBOL = /^[\p{L}\p{N}^][\p{L}\p{N}.\-/=^:]{0,23}$/u;

function readList(value: unknown): readonly Watchlist[] {
  const { id, name, symbols } = fields(value);
  if (text(id) === '') return [];
  const known = list(symbols)
    .map(text)
    .filter((symbol) => SYMBOL.test(symbol));
  return [{ id: text(id), name: text(name), symbols: [...new Set(known)] }];
}
function readListing(value: unknown): Listing | null {
  const told = fields(value);
  const [symbol, name, zone] = [text(told.symbol), text(told.name), text(told.zone)];
  if (!SYMBOL.test(symbol) || zone === '') return null;
  return {
    symbol,
    name: name || symbol,
    zone,
    exchange: text(told.exchange),
    currency: /^[A-Z]{3}$/.test(text(told.currency)) ? text(told.currency) : 'USD',
  };
}

/** Takes what is good of a saved library; null where the text is none. */
export function readStocks(source: string): StocksLibrary | null {
  let saved: Fields;
  try {
    saved = fields(JSON.parse(source));
  } catch {
    // The caller keeps the text, which another version may have written.
    return null;
  }
  if (!Array.isArray(saved.lists)) return null;
  const read = saved.lists.flatMap(readList);
  const lists = [...new Map(read.map((one) => [one.id, one])).values()];
  const kept = fields(saved.preferences);
  const own = lists.some(({ id }) => id === OWN)
    ? lists
    : [{ id: OWN, name: OWN_NAME, symbols: [] }, ...lists];
  return {
    lists: own,
    listings: Object.fromEntries(
      Object.values(fields(saved.listings)).flatMap((one) => {
        const listing = readListing(one);
        return listing ? [[listing.symbol, listing]] : [];
      }),
    ),
    preferences: {
      list: own.find(({ id }) => id === kept.list)?.id ?? OWN,
      symbol: SYMBOL.test(text(kept.symbol)) ? text(kept.symbol) : null,
      range: RANGES.find((one) => one === kept.range) ?? PREFERENCES.range,
      pill: PILLS.find((one) => one === kept.pill) ?? PREFERENCES.pill,
      sort: SORTS.find((one) => one === kept.sort) ?? PREFERENCES.sort,
      down: kept.down !== false,
      sidebar: kept.sidebar !== false,
      volume: kept.volume !== false,
    },
  };
}

export const firstStocks = (): StocksLibrary => ({
  lists: [{ id: OWN, name: OWN_NAME, symbols: FIRST_SYMBOLS }],
  listings: Object.fromEntries(
    SAMPLES.filter(({ symbol }) => FIRST_SYMBOLS.some((one) => one === symbol)).map(
      ({ symbol, name, exchange, currency, zone }) => [
        symbol,
        { symbol, name, exchange, currency, zone },
      ],
    ),
  ),
  preferences: PREFERENCES,
});

export const openStocks = (
  port: StorePort,
  first: () => StocksLibrary = firstStocks,
): StocksStore =>
  keepText(port, {
    read: readStocks,
    write: (library) => JSON.stringify(library),
    first,
    empty: EMPTY_STOCKS,
    unread: 'The saved watchlists cannot be read. They are left alone, and new ones are not kept.',
  });
