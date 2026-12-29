/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fields, number, startOf, tellJson, text } from './ask.js';
import { DAY, HOUR } from './hours.js';
import type { Candle, Listing, MarketData, Quote, Range } from './types.js';

/** Who fixes the rates, once on each working day. */
export const RATES_NAME = 'ECB';
const API = 'https://api.frankfurter.dev/v1';
const PAIR = /^([A-Z]{3})([A-Z]{3})=X$/;
export const isPair = (symbol: string): boolean => PAIR.test(symbol);

const FIRST = Date.UTC(1999, 0, 4);
/** At about 16:00 in Frankfurt. */
const FIXED = 15 * HOUR;
/** So far back there are two rates also around long holidays. */
const BACK = 14 * DAY;
const MOST = 400;
const FOUND = 6;
const dayWords = (at: number): string => new Date(at).toISOString().slice(0, 10);

const listingOf = (from: string, to: string): Listing => ({
  symbol: `${from}${to}=X`,
  name: `${from}/${to}`,
  exchange: RATES_NAME,
  currency: to,
  zone: 'Europe/Berlin',
});

/** The rates of the days, the oldest first. */
export function readRates(value: unknown, to: string): readonly Candle[] {
  return Object.entries(fields(fields(value).rates))
    .flatMap(([day, rates]): readonly Candle[] => {
      const rate = number(fields(rates)[to]);
      const at = Date.parse(`${day}T00:00:00Z`) + FIXED;
      return rate === null || Number.isNaN(at)
        ? []
        : [{ at, open: rate, high: rate, low: rate, close: rate, volume: 0 }];
    })
    .toSorted((one, other) => one.at - other.at);
}

/** Every so many of them, and always the last. */
function thin(candles: readonly Candle[]): readonly Candle[] {
  const step = Math.ceil(candles.length / MOST);
  return candles.filter((_, at) => (candles.length - 1 - at) % step === 0);
}

/** Currencies at the reference rates of the European Central Bank. */
export function ratesMarket(get: typeof fetch, now: () => number): MarketData {
  let names: readonly (readonly [string, string])[] | undefined;
  const ratesOf = async (
    symbol: string,
    start: number,
    signal: AbortSignal,
  ): Promise<readonly Candle[]> => {
    const [, from = '', to = ''] = PAIR.exec(symbol) ?? [];
    if (from === to) return [];
    const given = new URLSearchParams({ base: from, symbols: to });
    const url = `${API}/${dayWords(start)}..?${String(given)}`;
    return readRates(await tellJson(get, url, RATES_NAME, signal), to);
  };
  return {
    simulated: false,
    every: { quotes: HOUR, chart: HOUR },
    find: async (query, signal) => {
      names ??= Object.entries(
        fields(await tellJson(get, `${API}/currencies`, RATES_NAME, signal)),
      ).map(([code, name]) => [code, text(name)] as const);
      const wanted = query.toUpperCase().replaceAll(/[^\p{L}]/gu, '');
      if (wanted === '') return [];
      const codes = new Set(names.map(([code]) => code));
      const [from, to] = [wanted.slice(0, 3), wanted.slice(3, 6)];
      if (from !== to && codes.has(from) && codes.has(to)) return [listingOf(from, to)];
      return names
        .filter(
          ([code, name]) =>
            code !== 'USD' &&
            (code.startsWith(wanted) || name.toUpperCase().replaceAll(' ', '').includes(wanted)),
        )
        .slice(0, FOUND)
        .map(([code]) => listingOf(code, 'USD'));
    },
    quote: async (symbol, signal): Promise<Quote | null> => {
      const [, from = '', to = ''] = PAIR.exec(symbol) ?? [];
      const rates = await ratesOf(symbol, now() - BACK, signal);
      const [last, before] = [rates.at(-1), rates.at(-2)];
      if (!last || !before) return null;
      return {
        ...listingOf(from, to),
        price: last.close,
        before: before.close,
        open: null,
        high: null,
        low: null,
        volume: null,
        averageVolume: null,
        high52: null,
        low52: null,
        marketCap: null,
        earningsRatio: null,
        earnings: null,
        yield: null,
        beta: null,
        phase: 'closed',
        outside: null,
        at: last.at,
      };
    },
    chart: async (symbol, range: Range, signal) => {
      // There is one rate a day: a day is the way from the one before.
      const start = range === '1D' ? now() - BACK : startOf(range, now(), FIRST);
      const rates = await ratesOf(symbol, start, signal);
      const candles = thin(range === '1D' ? rates.slice(-2) : rates);
      return {
        symbol,
        range,
        candles,
        base: candles[0]?.open ?? 0,
        room: candles.length,
        zone: 'Europe/Berlin',
      };
    },
  };
}
