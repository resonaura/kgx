/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { joinCandles } from '../../src/programs/stocks/market/coins.js';
import { isReal, openMarket } from '../../src/programs/stocks/market/open.js';

/** Tuesday, the day on which the rates below were fixed. */
const NOW = Date.UTC(2026, 11, 29, 17);
const none = new AbortController().signal;
const DAY = 86_400_000;

const CURRENCIES = [
  { id: 'BTC', name: 'Bitcoin', details: { type: 'crypto' } },
  { id: 'EUR', name: 'Euro', details: { type: 'fiat' } },
  { id: 'OLD', name: 'Bitcoin of old', details: { type: 'crypto' } },
];
const PRODUCTS = [
  { id: 'BTC-USD', status: 'online' },
  { id: 'OLD-USD', status: 'delisted' },
];

/** The two services as they answer, with candles since a day of `first`. */
function services(first = NOW - 500 * DAY) {
  const asked: string[] = [];
  const get = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    asked.push(url.pathname);
    const tell = (value: unknown, status = 200): Response => Response.json(value, { status });
    if (url.pathname === '/currencies') return tell(CURRENCIES);
    if (url.pathname === '/products') return tell(PRODUCTS);
    if (url.pathname === '/products/BTC-USD/stats')
      return tell({ open: '100', high: '120', low: '90', last: '110', volume: '7.5' });
    if (url.pathname === '/products/BTC-USD/candles') {
      const length = Number(url.searchParams.get('granularity')) * 1000;
      const [start, end] = ['start', 'end'].map((name) =>
        Date.parse(url.searchParams.get(name) ?? ''),
      ) as [number, number];
      const rows: number[][] = [];
      for (let at = Math.ceil(Math.max(start, first) / length) * length; at <= end; at += length)
        rows.unshift([at / 1000, 1, 4, 2, 3, 10]);
      return tell(rows);
    }
    if (url.pathname === '/v1/currencies') return tell({ EUR: 'Euro', GBP: 'British Pound' });
    if (url.pathname.startsWith('/v1/finance/search')) {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      return tell({
        quotes: q.includes('apple')
          ? [{ symbol: 'AAPL', shortname: 'Apple Inc.', exchDisp: 'NASDAQ', quoteType: 'EQUITY' }]
          : [],
      });
    }
    if (url.pathname === '/v8/finance/chart/AAPL')
      return tell({
        chart: {
          result: [
            {
              meta: {
                symbol: 'AAPL',
                shortName: 'Apple Inc.',
                exchangeName: 'NMS',
                currency: 'USD',
                exchangeTimezoneName: 'America/New_York',
                regularMarketPrice: 230.5,
                chartPreviousClose: 228.0,
                regularMarketDayHigh: 232.0,
                regularMarketDayLow: 227.5,
                regularMarketVolume: 51_000_000,
                regularMarketTime: Math.floor(NOW / 1000),
              },
              timestamp: [Math.floor(NOW / 1000) - 3600, Math.floor(NOW / 1000)],
              indicators: {
                quote: [
                  { open: [228.5, 229.0], high: [231.0, 232.0], low: [227.5, 228.8], close: [229.0, 230.5], volume: [20_000_000, 31_000_000] },
                ],
              },
            },
          ],
        },
      });
    if (url.pathname.startsWith('/v1/'))
      return tell({ rates: { '2026-12-29': { USD: 1.07 }, '2026-12-28': { USD: 1.06 } } });
    return tell({ message: 'NotFound' }, 404);
  });
  return { market: openMarket({ fetch: get, now: () => NOW }), asked, get };
}

describe('the market without a key', () => {
  it('tells which prices are real', () => {
    const { market } = services();
    expect(['BTC-USD', 'EURUSD=X', 'AAPL', 'BRK-B'].map((one) => isReal(market, one))).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it('has real prices for coins, currencies, and shares without a key', async () => {
    const { market } = services();
    expect(await market.quote('BTC-USD', none)).toMatchObject({
      name: 'Bitcoin',
      price: 110,
      before: 100,
      exchange: 'Coinbase',
    });
    expect(await market.quote('EURUSD=X', none)).toMatchObject({
      name: 'EUR/USD',
      price: 1.07,
      before: 1.06,
      exchange: 'ECB',
      at: Date.UTC(2026, 11, 29, 15),
    });
    expect(await market.quote('AAPL', none)).toMatchObject({
      symbol: 'AAPL',
      name: 'Apple Inc.',
      price: 230.5,
      before: 228.0,
    });
  });

  it('does not know a coin that is not traded, and says when a service is away', async () => {
    const { market, get } = services();
    expect(await market.quote('NOPE-USD', none)).toBeNull();
    get.mockResolvedValue(new Response('', { status: 503 }));
    await expect(market.quote('BTC-USD', none)).rejects.toThrow('Coinbase: 503');
    // The next one asks again.
    await expect(market.chart('EURUSD=X', '1W', none)).rejects.toThrow('ECB: 503');
  });

  it('reads a long chart page by page, each day once, back to the first trade', async () => {
    const { market, asked } = services();
    const { candles } = await market.chart('BTC-USD', '1Y', none);
    expect(candles).toHaveLength(365);
    expect(candles.every(({ at }, index) => at === (candles[0]?.at ?? 0) + index * DAY)).toBe(true);
    expect(asked.filter((path) => path.endsWith('candles'))).toHaveLength(2);
    asked.length = 0;
    await market.chart('BTC-USD', '10Y', none);
    expect(asked).toHaveLength(3);
  });

  it('finds shares, coins that are traded, and pairs of currencies', async () => {
    const { market } = services();
    const find = async (query: string) =>
      (await market.find(query, none)).map(({ symbol }) => symbol);
    expect(await find('bitcoin')).toEqual(['BTC-USD']);
    expect(await find('eur/gbp')).toContain('EURGBP=X');
    expect(await find('pound')).toContain('GBPUSD=X');
    expect(await find('apple')).toContain('AAPL');
  });

  it('handles offline search gracefully without crashing', async () => {
    const { market, get } = services();
    get.mockRejectedValue(new TypeError('no network'));
    expect(await market.find('apple', none)).toEqual([]);
  });

  it('makes nothing up about what is real', async () => {
    const { market } = services();
    expect(await market.stories?.(['BTC-USD'], none)).toEqual([]);
    expect(await market.stories?.([], none)).toEqual([]);
  });
});

it('joins candles with the first opening and the last close', () => {
  const at = (open: number, high: number, low: number, close: number, when: number) => ({
    at: when,
    open,
    high,
    low,
    close,
    volume: 1,
  });
  expect(joinCandles([at(1, 5, 1, 2, 0), at(2, 9, 0, 3, 1), at(3, 4, 3, 4, 2)], 2)).toEqual([
    { at: 0, open: 1, high: 9, low: 0, close: 3, volume: 2 },
    { at: 2, open: 3, high: 4, low: 3, close: 4, volume: 1 },
  ]);
});
