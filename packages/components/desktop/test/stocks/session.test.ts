/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitLinks } from '../../src/programs/links.js';
import { firstStocks, openStocks, readStocks } from '../../src/programs/stocks/library/store.js';
import { OWN } from '../../src/programs/stocks/library/types.js';
import { followStocks, linkToStock } from '../../src/programs/stocks/links.js';
import { simulatedMarket } from '../../src/programs/stocks/market/simulate.js';
import { MarketError } from '../../src/programs/stocks/market/twelve.js';
import { StocksSession } from '../../src/programs/stocks/session.js';

const NOON = Date.UTC(2026, 11, 29, 17);
let kept: string | null = null;
let key: string | null = null;

function open(market = (_key: string | null) => simulatedMarket(() => NOON)): StocksSession {
  const store = openStocks({ load: () => kept, save: (text) => void (kept = text) });
  return new StocksSession(store, {
    openLink: () => undefined,
    copy: () => undefined,
    key: { read: async () => key, keep: async (next) => void (key = next) },
    market,
  });
}
const settle = () => vi.advanceTimersByTimeAsync(20);

beforeEach(() => {
  vi.useFakeTimers({ now: NOON });
  kept = key = null;
});
afterEach(() => vi.useRealTimers());

describe('the lists', () => {
  it('are kept, and read again', async () => {
    const session = open();
    const list = session.keepList(null, 'Mine');
    session.search('tesla');
    await settle();
    const [tesla] = session.view.state().found ?? [];
    expect(tesla?.symbol).toBe('TSLA');
    if (tesla) session.toggle(tesla);
    await session.end();
    const again = open();
    expect(again.list).toEqual({ id: list, name: 'Mine', symbols: ['TSLA'] });
    again.removeList(list);
    expect(again.list.id).toBe(OWN);
    // The first one is always there.
    again.removeList(OWN);
    expect(again.library.lists.map(({ id }) => id)).toEqual([OWN]);
    await again.end();
  });

  it('are sorted by what is chosen, and by hand after a move', async () => {
    const session = open();
    const stop = session.live.watch(() => ({ symbols: session.list.symbols }));
    await settle();
    session.sort('percent', true);
    const { quotes } = session.live.state.state();
    const parts = session.shown().map((symbol) => {
      const quote = quotes[symbol];
      return quote ? quote.price / quote.before : 0;
    });
    expect(parts).toEqual(parts.toSorted((one, other) => other - one));
    const [first, second] = session.shown();
    session.move(first ?? '', null);
    expect(session.library.preferences.sort).toBe('manual');
    expect(session.shown()[0]).toBe(second);
    expect(session.shown().at(-1)).toBe(first);
    stop();
    await session.end();
  });

  it('that cannot be read are left alone', async () => {
    kept = '{"lists":';
    const session = open();
    expect(session.store.problem.state()).not.toBeNull();
    session.keepList(null, 'New');
    await session.end();
    expect(kept).toBe('{"lists":');
  });

  it('take only what is good', () => {
    const text = JSON.stringify({
      lists: [
        { id: OWN, name: 'x', symbols: ['AAPL', 'AAPL', 7, 'no such\nthing'] },
        { name: 'nameless' },
      ],
      listings: { AAPL: { symbol: 'AAPL', zone: 'America/New_York', currency: 'dollars' } },
      preferences: { list: 'gone', range: '9Z', pill: 'cap' },
    });
    expect(readStocks(text)).toMatchObject({
      lists: [{ id: OWN, symbols: ['AAPL'] }],
      listings: { AAPL: { name: 'AAPL', currency: 'USD' } },
      preferences: { list: OWN, range: '1D', pill: 'cap' },
    });
    expect(readStocks('[]')).toBeNull();
    const first = firstStocks();
    expect(readStocks(JSON.stringify(first))).toEqual(first);
  });
});

describe('the prices', () => {
  it('are asked for only while somebody looks', async () => {
    const market = simulatedMarket(() => NOON);
    const quote = vi.fn(market.quote);
    const session = open(() => ({ ...market, quote, every: { quotes: 5000, chart: 5000 } }));
    const stop = session.live.watch(() => ({ symbols: ['AAPL'] }));
    await vi.advanceTimersByTimeAsync(4000);
    expect(quote).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2100);
    expect(quote).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(quote).toHaveBeenCalledTimes(2);
    await session.end();
  });

  it('come from the key of the person, and a bad one is told of', async () => {
    const market = vi.fn((given: string | null) => ({
      ...simulatedMarket(() => NOON),
      simulated: given === null,
      quote: async () => {
        if (given === 'bad') throw new MarketError('key', 'no');
        return null;
      },
    }));
    const session = open(market);
    await session.useKey('bad');
    expect(key).toBe('bad');
    expect(session.view.state().real).toBe(true);
    const stop = session.live.watch(() => ({ symbols: ['AAPL'] }));
    await settle();
    expect(session.live.state.state().trouble).toBe(
      'The key is not accepted. Check it in the settings.',
    );
    await session.useKey(null);
    expect(key).toBeNull();
    expect(session.live.source.simulated).toBe(true);
    stop();
    await session.end();
  });

  it('are opened by a link, as from the widget', async () => {
    const session = open();
    followStocks(session, splitLinks([linkToStock('^DJI')]).links);
    expect(session.library.preferences.symbol).toBe('^DJI');
    await session.end();
  });
});
