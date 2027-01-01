/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { newId } from '../notes/text/types.js';
import { createValue } from '../../core/value.js';
import { Live, troubleOf } from './live.js';
import type { Said } from '../../locale/phrase.js';
import type { StocksStore } from './library/store.js';
import {
  OWN,
  PILLS,
  type Sort,
  type StocksLibrary,
  type StocksPreferences,
  type Watchlist,
} from './library/types.js';
import { openMarket } from './market/open.js';
import { twelveMarket } from './market/twelve.js';
import type { Listing, MarketData, Range } from './market/types.js';

export interface StocksHost {
  readonly openLink: (url: string) => void;
  readonly copy: (text: string) => void;
  /** The key of the person to real prices, kept where secrets are. */
  readonly key: {
    readonly read: () => Promise<string | null>;
    readonly keep: (key: string | null) => Promise<void>;
  };
  readonly market?: (key: string | null) => MarketData;
}

export type StocksDialog =
  | { readonly kind: 'list'; readonly list: string | null; readonly add?: Listing }
  | { readonly kind: 'remove-list'; readonly list: string }
  | { readonly kind: 'lists' }
  | { readonly kind: 'settings' };

export interface StocksLook {
  readonly query: string;
  readonly searching: number;
  readonly found: readonly Listing[] | null;
  readonly dialog: StocksDialog | null;
  readonly trouble: Said | null;
  /** Whether prices are real. */
  readonly real: boolean;
  /** Whether a personal Twelve Data API key is configured. */
  readonly customKey: boolean;
}

const LATER = 220;
const marketFor = (key: string | null): MarketData =>
  key === null ? openMarket() : twelveMarket({ key });

/** What the person does in Stocks. */
export class StocksSession {
  readonly view = createValue<StocksLook>({
    query: '',
    searching: 0,
    found: null,
    dialog: null,
    trouble: null,
    real: true,
    customKey: false,
  });
  readonly live: Live;
  private readonly market: (key: string | null) => MarketData;
  private looking: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    readonly store: StocksStore,
    readonly host: StocksHost,
  ) {
    this.market = host.market ?? marketFor;
    this.live = new Live(this.market(null));
    void host.key.read().then(
      (key) => {
        if (key !== null) this.use(key);
      },
      (error: unknown) => this.set({ trouble: troubleOf(error) }),
    );
  }

  set(next: Partial<StocksLook>): void {
    this.view.set((view) => ({ ...view, ...next }));
  }
  get library(): StocksLibrary {
    return this.store.state();
  }
  get list(): Watchlist {
    const { lists, preferences } = this.library;
    return (
      lists.find(({ id }) => id === preferences.list) ??
      lists[0] ?? { id: OWN, name: '', symbols: [] }
    );
  }
  prefer(change: Partial<StocksPreferences>): void {
    this.store.set((library) => ({
      ...library,
      preferences: { ...library.preferences, ...change },
    }));
  }

  private use(key: string | null): void {
    const next = this.market(key);
    this.live.use(next);
    this.set({ real: !next.simulated, customKey: key !== null, found: null, query: '' });
  }
  async useKey(key: string | null): Promise<void> {
    try {
      await this.host.key.keep(key);
      this.use(key);
    } catch (error) {
      this.set({ trouble: troubleOf(error) });
    }
  }

  // Looking

  listing(symbol: string): Listing | undefined {
    const found = this.view.state().found?.find((one) => one.symbol === symbol);
    return this.live.state.state().quotes[symbol] ?? this.library.listings[symbol] ?? found;
  }
  open(symbol: string | null): void {
    const listing = symbol === null ? undefined : this.listing(symbol);
    if (listing) this.learn(listing);
    this.prefer({ symbol });
    this.live.look();
  }
  private learn({ symbol, name, exchange, currency, zone }: Listing): void {
    if (this.library.listings[symbol]) return;
    this.store.set((library) => ({
      ...library,
      listings: { ...library.listings, [symbol]: { symbol, name, exchange, currency, zone } },
    }));
  }
  range(range: Range): void {
    this.prefer({ range });
    this.live.look();
  }
  turnPill(): void {
    const { pill } = this.library.preferences;
    this.prefer({ pill: PILLS[(PILLS.indexOf(pill) + 1) % PILLS.length] ?? 'percent' });
  }
  sort(sort: Sort, down: boolean): void {
    this.prefer({ sort, down });
  }

  search(query: string): void {
    this.set({ query });
    clearTimeout(this.timer);
    this.looking?.abort();
    if (query.trim() === '') return this.set({ found: null });
    const looking = new AbortController();
    this.looking = looking;
    const find = async (): Promise<void> => {
      try {
        const found = await this.live.source.find(query.trim(), looking.signal);
        if (!looking.signal.aborted) this.set({ found, trouble: null });
      } catch (error) {
        if (!looking.signal.aborted) this.set({ found: [], trouble: troubleOf(error) });
      }
    };
    const { simulated, real } = this.live.source;
    this.timer = setTimeout(() => void find(), simulated && !real ? 0 : LATER);
  }

  // Lists

  private change(id: string, how: (list: Watchlist) => Watchlist): void {
    this.store.set((library) => ({
      ...library,
      lists: library.lists.map((one) => (one.id === id ? how(one) : one)),
    }));
  }
  has(symbol: string, id: string = this.list.id): boolean {
    return this.library.lists.find((one) => one.id === id)?.symbols.includes(symbol) === true;
  }
  add(listing: Listing, id: string = this.list.id): void {
    this.learn(listing);
    const { symbol } = listing;
    if (!this.has(symbol, id))
      this.change(id, (one) => ({ ...one, symbols: [...one.symbols, symbol] }));
    this.live.look();
  }
  remove(symbol: string, id: string = this.list.id): void {
    this.change(id, (one) => ({ ...one, symbols: one.symbols.filter((each) => each !== symbol) }));
  }
  toggle(listing: Listing, id: string = this.list.id): void {
    if (this.has(listing.symbol, id)) this.remove(listing.symbol, id);
    else this.add(listing, id);
  }
  /** Puts a symbol before another one, or at the end. It stays there: the list is by hand then. */
  move(symbol: string, before: string | null): void {
    if (symbol === before) return;
    const shown = this.shown();
    this.change(this.list.id, (one) => {
      const rest = shown.filter((each) => each !== symbol);
      const at = before === null ? rest.length : rest.indexOf(before);
      return { ...one, symbols: rest.toSpliced(at < 0 ? rest.length : at, 0, symbol) };
    });
    this.prefer({ sort: 'manual' });
  }
  keepList(id: string | null, name: string): string {
    if (id !== null) {
      this.change(id, (one) => ({ ...one, name }));
      return id;
    }
    const list: Watchlist = { id: newId(), name, symbols: [] };
    this.store.set((library) => ({ ...library, lists: [...library.lists, list] }));
    this.prefer({ list: list.id });
    return list.id;
  }
  removeList(id: string): void {
    if (id === OWN) return;
    this.store.set((library) => ({
      ...library,
      lists: library.lists.filter((one) => one.id !== id),
      preferences: {
        ...library.preferences,
        list: library.preferences.list === id ? OWN : library.preferences.list,
      },
    }));
  }
  moveList(id: string, by: number): void {
    this.store.set((library) => {
      const at = library.lists.findIndex((one) => one.id === id);
      const list = library.lists[at];
      const to = at + by;
      if (!list || to < 0 || to >= library.lists.length) return library;
      return { ...library, lists: library.lists.toSpliced(at, 1).toSpliced(to, 0, list) };
    });
  }
  /** Opens the list after this one, or the one before. */
  turnList(by: number): void {
    const { lists } = this.library;
    const at = lists.findIndex(({ id }) => id === this.list.id);
    const next = lists[(at + by + lists.length) % lists.length];
    if (next) this.prefer({ list: next.id });
  }

  /** The symbols of the open list, in the order in which they are shown. */
  shown(): readonly string[] {
    const { sort, down } = this.library.preferences;
    const { symbols } = this.list;
    if (sort === 'manual') return symbols;
    const { quotes } = this.live.state.state();
    if (sort === 'symbol' || sort === 'name') {
      const word = (symbol: string): string =>
        sort === 'symbol' ? symbol : (this.listing(symbol)?.name ?? symbol);
      const sorted = symbols.toSorted((one, other) => word(one).localeCompare(word(other)));
      return down ? sorted.toReversed() : sorted;
    }
    const value = (symbol: string): number => {
      const quote = quotes[symbol];
      const found =
        quote &&
        (sort === 'cap'
          ? quote.marketCap
          : sort === 'price'
            ? quote.price - quote.before
            : quote.price / quote.before - 1);
      // Those of which nothing is known are the last ones, whichever way it goes.
      return found ?? (down ? -Infinity : Infinity);
    };
    return symbols.toSorted((one, other) =>
      down ? value(other) - value(one) : value(one) - value(other),
    );
  }

  /** Keeps the prices of what is seen fresh, for as long as there is a window. */
  watch = (): (() => void) =>
    this.live.watch(() => {
      const { symbol, range } = this.library.preferences;
      const { found, query } = this.view.state();
      const looked = query === '' || !this.live.source.simulated ? [] : (found ?? []).slice(0, 12);
      return {
        symbols: [...this.list.symbols, ...looked.map((one) => one.symbol)],
        ...(symbol === null ? {} : { open: { symbol, range } }),
        stories: symbol,
      };
    });

  async end(): Promise<void> {
    clearTimeout(this.timer);
    this.looking?.abort();
    await this.store.flush();
  }
}
