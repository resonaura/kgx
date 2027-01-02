/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { coinbaseMarket, isCoin } from './coins.js';
import { isPair, ratesMarket } from './rates.js';
import { yahooMarket } from './yahoo.js';
import type { MarketData } from './types.js';

export interface OpenOptions {
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
}

/** Whether a price is one that somebody pays, and not made up. */
export const isReal = ({ simulated, real }: MarketData, symbol: string): boolean =>
  !simulated || real?.(symbol) === true;

/**
 * Real live prices without any API key: Yahoo Finance for equities, ETFs, indices, and mutual
 * funds; Coinbase for crypto pairs; Frankfurter/ECB for FX rates.
 */
export function openMarket({
  fetch: get = (...given) => fetch(...given),
  now = Date.now,
}: OpenOptions = {}): MarketData {
  const yahoo = yahooMarket(get, now);
  const coins = coinbaseMarket(get, now);
  const rates = ratesMarket(get, now);
  const sourceOf = (symbol: string): MarketData =>
    isCoin(symbol) ? coins : isPair(symbol) ? rates : yahoo;
  return {
    simulated: false,
    real: () => true,
    every: yahoo.every,
    everyOf: (symbol) => sourceOf(symbol).every,
    find: async (query, signal) => {
      const found = await Promise.allSettled(
        [yahoo, coins, rates].map((source) => source.find(query, signal)),
      );
      signal.throwIfAborted();
      const seen = new Set<string>();
      const out = [];
      for (const one of found) {
        if (one.status !== 'fulfilled') continue;
        for (const item of one.value) {
          if (seen.has(item.symbol)) continue;
          seen.add(item.symbol);
          out.push(item);
        }
      }
      return out;
    },
    quote: (symbol, signal) => sourceOf(symbol).quote(symbol, signal),
    chart: (symbol, range, signal) => sourceOf(symbol).chart(symbol, range, signal),
    stories: (symbols, signal) => yahoo.stories?.(symbols, signal) ?? Promise.resolve([]),
  };
}
