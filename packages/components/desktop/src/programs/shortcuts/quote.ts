/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isReal, openMarket } from '../stocks/market/open.js';
import { twelveMarket } from '../stocks/market/twelve.js';
import type { Price } from './host.js';

/** The price of a share by the key that the person has given to Stocks; without one shares are made up. */
export const stockQuote =
  (keyOf: () => Promise<string | null>) =>
  async (symbol: string, signal: AbortSignal): Promise<Price | null> => {
    const key = await keyOf();
    const market = key === null ? openMarket() : twelveMarket({ key });
    const quote = await market.quote(symbol, signal);
    if (!quote) return null;
    const { name, price, before, currency } = quote;
    return {
      symbol: quote.symbol,
      name,
      price,
      before,
      currency,
      simulated: !isReal(market, symbol),
    };
  };
