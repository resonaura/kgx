/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { FRANKFURT, NEW_YORK, phaseOf } from '../../src/programs/stocks/market/hours.js';
import { sampleOf, SAMPLES } from '../../src/programs/stocks/market/listings.js';
import {
  simulatedChart,
  simulatedMarket,
  simulatedQuote,
} from '../../src/programs/stocks/market/simulate.js';
import { tellStories } from '../../src/programs/stocks/market/stories.js';
import { MarketError, twelveMarket } from '../../src/programs/stocks/market/twelve.js';
import { RANGES } from '../../src/programs/stocks/market/types.js';

/** Tuesday, noon in New York. */
const NOON = Date.UTC(2026, 11, 29, 17);
const apple = sampleOf('AAPL') ?? SAMPLES[0]!;
const none = new AbortController().signal;

describe('the hours', () => {
  it('knows the day of each market', () => {
    const at = (hour: number, minute = 0): number => Date.UTC(2026, 11, 29, hour, minute);
    expect(phaseOf(NEW_YORK, at(14, 29))).toBe('pre');
    expect(phaseOf(NEW_YORK, at(14, 30))).toBe('open');
    expect(phaseOf(NEW_YORK, at(21))).toBe('after');
    expect(phaseOf(NEW_YORK, Date.UTC(2026, 11, 26, 17))).toBe('closed');
    expect(phaseOf(FRANKFURT, at(16, 29))).toBe('open');
    expect(phaseOf(FRANKFURT, at(17))).toBe('closed');
  });
});

describe('the made up market', () => {
  it('has the same price at the same moment, also in a day', () => {
    expect(simulatedQuote(apple, NOON)).toEqual(simulatedQuote(apple, NOON));
    const early = simulatedChart(apple, '1D', NOON).candles;
    const late = simulatedChart(apple, '1D', NOON + 3_600_000).candles;
    // The last candle of the earlier one was not over.
    expect(late.slice(0, early.length - 1)).toEqual(early.slice(0, -1));
  });

  it('ends each range at the price of now', () => {
    const { price, before } = simulatedQuote(apple, NOON);
    for (const range of RANGES) {
      const chart = simulatedChart(apple, range, NOON);
      expect(chart.candles.at(-1)?.close).toBeCloseTo(price, 2);
      const times = chart.candles.map(({ at }) => at);
      expect(times).toEqual(times.toSorted((one, other) => one - other));
      expect(
        chart.candles.every(
          ({ low, high, open, close }) =>
            low <= Math.min(open, close) && high >= Math.max(open, close),
        ),
      ).toBe(true);
    }
    expect(simulatedChart(apple, '1D', NOON).base).toBeCloseTo(before, 6);
  });

  it('leaves room for what is left of a day', () => {
    const { candles, room } = simulatedChart(apple, '1D', NOON);
    expect(room).toBe(195);
    expect(candles.length).toBe(75);
  });

  it('tells only what its prices did', () => {
    const stories = tellStories(
      SAMPLES.map(({ symbol }) => symbol),
      NOON,
    );
    expect(stories[0]?.kind).toBe('market');
    for (const story of stories) {
      if (story.kind !== 'moves') continue;
      const { price, before } = simulatedQuote(sampleOf(story.symbol) ?? apple, NOON);
      expect(story.value).toBeCloseTo(price / before - 1, 6);
      // The line goes the way of the words.
      expect(Math.sign((story.line.at(-1) ?? 0) - story.before)).toBe(Math.sign(story.value));
    }
  });

  it('says that it is made up, and does not know what is not there', async () => {
    const market = simulatedMarket(() => NOON);
    expect(market.simulated).toBe(true);
    await expect(market.quote('NOPE', none)).resolves.toBeNull();
  });
});

describe('real prices', () => {
  const json = (value: unknown, status = 200): Response =>
    new Response(JSON.stringify(value), { status });
  const QUOTE = {
    name: 'Apple Inc.',
    exchange: 'NASDAQ',
    currency: 'USD',
    close: '101.5',
    previous_close: '100',
    volume: '12',
    is_market_open: true,
    last_quote_at: 1_798_000_000,
    fifty_two_week: { low: '80', high: '120' },
  };

  it('reads a quote, and sends the key in a header only', async () => {
    const get = vi.fn<typeof fetch>(async () => json(QUOTE));
    const market = twelveMarket({ key: 'secret', fetch: get });
    await expect(market.quote('^GSPC', none)).resolves.toMatchObject({
      symbol: '^GSPC',
      price: 101.5,
      before: 100,
      high52: 120,
      marketCap: null,
      phase: 'open',
    });
    const [url, init] = get.mock.calls[0] ?? [];
    expect(String(url)).toContain('symbol=SPX');
    expect(String(url)).not.toContain('secret');
    expect(new Headers(init?.headers).get('authorization')).toBe('apikey secret');
  });

  it('shows only the last day, in the time of its market', async () => {
    const value = (datetime: string, close: string) => ({
      datetime,
      open: '1',
      high: '3',
      low: '1',
      close,
      volume: '5',
    });
    const market = twelveMarket({
      key: 'k',
      fetch: async (url) =>
        json(
          String(url).includes('/quote')
            ? QUOTE
            : {
                meta: { exchange_timezone: 'America/New_York' },
                values: [
                  value('2026-12-29 09:35:00', '2'),
                  value('2026-12-29 09:30:00', '1.5'),
                  value('2026-12-28 15:55:00', '9'),
                  { datetime: 'nonsense' },
                ],
              },
        ),
    });
    const chart = await market.chart('AAPL', '1D', none);
    expect(chart.candles.map(({ at, close }) => [at, close])).toEqual([
      [Date.UTC(2026, 11, 29, 14, 30), 1.5],
      [Date.UTC(2026, 11, 29, 14, 35), 2],
    ]);
    expect(chart).toMatchObject({ base: 100, room: 78 });
  });

  it('says why there are none', async () => {
    const refusal = async (answer: Response): Promise<unknown> =>
      twelveMarket({ key: 'k', fetch: async () => answer })
        .quote('AAPL', none)
        .catch((error: unknown) => (error instanceof MarketError ? error.refusal : error));
    // This service tells of errors in an answer that is good otherwise.
    await expect(refusal(json({ status: 'error', code: 401 }))).resolves.toBe('key');
    await expect(refusal(json({ status: 'error', code: 429 }, 429))).resolves.toBe('limit');
    await expect(refusal(json({ status: 'error', code: 403 }))).resolves.toBe('plan');
    await expect(refusal(new Response('<html>', { status: 502 }))).resolves.toBe('other');
    await expect(refusal(json({ status: 'error', code: 404 }))).resolves.toBeNull();
  });

  it('asks eight times a minute, and the ninth waits', async () => {
    let now = 0;
    const waits: number[] = [];
    const market = twelveMarket({
      key: 'k',
      fetch: async () => json(QUOTE),
      now: () => now,
      wait: async (ms) => {
        waits.push(ms);
        now += ms;
      },
    });
    await Promise.all(Array.from({ length: 9 }, () => market.quote('AAPL', none)));
    expect(waits).toEqual([60_000]);
  });
});
