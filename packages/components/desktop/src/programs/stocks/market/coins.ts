/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fields, list, number, startOf, tellJson, text } from './ask.js';
import { DAY, HOUR, MINUTE } from './hours.js';
import type { Candle, Chart, Listing, MarketData, Quote, Range } from './types.js';

export const COINBASE_NAME = 'Coinbase';
const API = 'https://api.exchange.coinbase.com';
const COIN = /^[A-Z0-9]{2,12}-(USD|EUR|GBP)$/;
/** `BTC-USD`. A share with a class, such as `BRK-B`, is none. */
export const isCoin = (symbol: string): boolean => COIN.test(symbol);

/** How long a candle is, out of those that the exchange has, and how many are shown as one. */
const CANDLES: Readonly<Record<Range, readonly [length: number, together: number]>> = {
  '1D': [5 * MINUTE, 1],
  '1W': [HOUR, 1],
  '1M': [6 * HOUR, 1],
  '3M': [DAY, 1],
  '6M': [DAY, 1],
  YTD: [DAY, 1],
  '1Y': [DAY, 1],
  '2Y': [DAY, 2],
  '5Y': [DAY, 7],
  '10Y': [DAY, 7],
  ALL: [DAY, 14],
};
/** It gives so many at once. */
const PAGE = 300;
/** The first trades there. */
const FIRST = Date.UTC(2015, 6, 20);
const FOUND = 5;

function readCandle(value: unknown): readonly Candle[] {
  const [time, low, high, open, close, volume] = list(value).map(number);
  if (time == null || low == null || high == null || open == null || close == null) return [];
  return [{ at: time * 1000, open, high, low, close, volume: volume ?? 0 }];
}

/** Several candles in a row as one. */
export function joinCandles(candles: readonly Candle[], together: number): readonly Candle[] {
  if (together === 1) return candles;
  return Array.from({ length: Math.ceil(candles.length / together) }, (_, at) =>
    candles.slice(at * together, (at + 1) * together),
  ).flatMap((some) => {
    const [first, last] = [some[0], some.at(-1)];
    if (!first || !last) return [];
    return [
      {
        at: first.at,
        open: first.open,
        close: last.close,
        high: Math.max(...some.map(({ high }) => high)),
        low: Math.min(...some.map(({ low }) => low)),
        volume: some.reduce((sum, { volume }) => sum + volume, 0),
      },
    ];
  });
}

/** Coins at the prices of an exchange, which tells them to everybody. */
export function coinbaseMarket(get: typeof fetch, now: () => number): MarketData {
  const ask = (path: string, signal: AbortSignal): Promise<unknown> =>
    tellJson(get, `${API}/${path}`, COINBASE_NAME, signal);
  let names: Promise<ReadonlyMap<string, string>> | undefined;
  let traded: Promise<ReadonlySet<string>> | undefined;
  const once = async <Told>(work: Promise<Told>, forget: () => void): Promise<Told> => {
    try {
      return await work;
    } catch (error) {
      forget();
      throw error;
    }
  };
  // Asked for once and for everybody, so nobody who looks away ends it.
  const { signal: always } = new AbortController();
  const namesOf = (): Promise<ReadonlyMap<string, string>> => {
    names ??= ask('currencies', always).then(
      (all) =>
        new Map(
          list(all).flatMap((one) => {
            const { id, name, details } = fields(one);
            return fields(details).type === 'crypto' ? [[text(id), text(name)] as const] : [];
          }),
        ),
    );
    return once(names, () => (names = undefined));
  };
  const tradedNow = (): Promise<ReadonlySet<string>> => {
    traded ??= ask('products', always).then(
      (all) =>
        new Set(
          list(all).flatMap((one) => {
            const { id, status } = fields(one);
            return status === 'online' ? [text(id)] : [];
          }),
        ),
    );
    return once(traded, () => (traded = undefined));
  };
  const listingOf = (symbol: string, name: string): Listing => ({
    symbol,
    name,
    exchange: COINBASE_NAME,
    currency: symbol.slice(symbol.lastIndexOf('-') + 1),
    zone: 'UTC',
  });

  const chart = async (symbol: string, range: Range, signal: AbortSignal): Promise<Chart> => {
    const [length, together] = CANDLES[range];
    const start = startOf(range, now(), FIRST);
    const all: Candle[] = [];
    // From now backwards: what came before the first trade is not asked for.
    for (let end = now(); end > start; end -= PAGE * length) {
      const from = Math.max(start, end - PAGE * length);
      const given = new URLSearchParams({
        granularity: String(length / 1000),
        start: new Date(from).toISOString(),
        end: new Date(end).toISOString(),
      });
      const told = list(await ask(`products/${symbol}/candles?${String(given)}`, signal));
      if (told.length === 0) break;
      all.push(...told.flatMap(readCandle));
    }
    // Where one page ends and the next begins, a candle can be in both.
    const rows = [...new Map(all.map((one) => [one.at, one])).values()].toSorted(
      (one, other) => one.at - other.at,
    );
    const candles = joinCandles(rows, together);
    return {
      symbol,
      range,
      candles,
      base: candles[0]?.open ?? 0,
      room: candles.length,
      zone: 'UTC',
    };
  };
  return {
    simulated: false,
    every: { quotes: 10_000, chart: MINUTE },
    find: async (query, signal) => {
      const wanted = query.toUpperCase();
      const [known, open] = await Promise.all([namesOf(), tradedNow()]);
      signal.throwIfAborted();
      return [...known]
        .filter(
          ([id, name]) =>
            open.has(`${id}-USD`) &&
            (`${id}-USD`.startsWith(wanted) || name.toUpperCase().includes(wanted)),
        )
        .toSorted(([id], [other]) => Number(other === wanted) - Number(id === wanted))
        .slice(0, FOUND)
        .map(([id, name]) => listingOf(`${id}-USD`, name));
    },
    quote: async (symbol, signal): Promise<Quote | null> => {
      const [told, known] = await Promise.all([
        ask(`products/${symbol}/stats`, signal),
        // A price without the long name is still a price.
        namesOf().catch(() => new Map<string, string>()),
      ]);
      const stats = fields(told);
      const [price, open] = [number(stats.last), number(stats.open)];
      if (price === null || open === null) return null;
      const coin = symbol.slice(0, symbol.lastIndexOf('-'));
      return {
        ...listingOf(symbol, known.get(coin) ?? coin),
        price,
        // It trades day and night, so its change is that of the last 24 hours.
        before: open,
        open,
        high: number(stats.high),
        low: number(stats.low),
        volume: number(stats.volume),
        averageVolume: null,
        high52: null,
        low52: null,
        marketCap: null,
        earningsRatio: null,
        earnings: null,
        yield: null,
        beta: null,
        phase: 'open',
        outside: null,
        at: now(),
      };
    },
    chart,
  };
}
