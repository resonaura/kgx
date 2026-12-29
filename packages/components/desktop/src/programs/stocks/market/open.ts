/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { coinbaseMarket, isCoin } from './coins.js';
import { isPair, ratesMarket } from './rates.js';
import { simulatedMarket } from './simulate.js';
import { SAMPLES } from './listings.js';
import type { MarketData } from './types.js';

export interface OpenOptions {
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
}

/** Whether a price is one that somebody pays, and not made up. */
export const isReal = ({ simulated, real }: MarketData, symbol: string): boolean =>
  !simulated || real?.(symbol) === true;

/**
 * What everybody may ask for without a key: coins and currencies are real. The exchanges of shares
 * give their prices to nobody without a contract, so those are made up, and are marked as such.
 */
export function openMarket({
  fetch: get = (...given) => fetch(...given),
  now = Date.now,
}: OpenOptions = {}): MarketData {
  const samples = simulatedMarket(now);
  const coins = coinbaseMarket(get, now);
  const rates = ratesMarket(get, now);
  const sourceOf = (symbol: string): MarketData =>
    isCoin(symbol) ? coins : isPair(symbol) ? rates : samples;
  const real = (symbol: string): boolean => sourceOf(symbol) !== samples;
  const { stories } = samples;
  return {
    simulated: true,
    real,
    every: samples.every,
    everyOf: (symbol) => sourceOf(symbol).every,
    find: async (query, signal) => {
      const found = await Promise.allSettled(
        [samples, coins, rates].map((source) => source.find(query, signal)),
      );
      signal.throwIfAborted();
      // Shares are found also where the network is away.
      const all = found.flatMap((one) => (one.status === 'fulfilled' ? one.value : []));
      return all.filter((one) => !real(one.symbol) || !SAMPLES.some((sample) => sample === one));
    },
    quote: (symbol, signal) => sourceOf(symbol).quote(symbol, signal),
    chart: (symbol, range, signal) => sourceOf(symbol).chart(symbol, range, signal),
    ...(stories
      ? {
          // Nobody tells of the real ones, and nothing is made up about them.
          stories: async (symbols, signal) => {
            const all = symbols.length > 0 ? symbols : SAMPLES.map(({ symbol }) => symbol);
            const told = all.filter((symbol) => !real(symbol));
            return told.length === 0 ? [] : stories(told, signal);
          },
        }
      : {}),
  };
}
