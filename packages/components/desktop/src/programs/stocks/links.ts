/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { linkTo, type ProgramLink } from '../links.js';
import type { StocksSession } from './session.js';

const SYMBOL = 'stock';
export const linkToStock = (symbol: string): string => linkTo('page', `${SYMBOL}/${symbol}`);

export function followStocks(session: StocksSession, links: readonly ProgramLink[]): void {
  for (const { kind, name } of links) {
    if (kind !== 'page' || !name.startsWith(`${SYMBOL}/`)) continue;
    const symbol = name.slice(SYMBOL.length + 1);
    session.open(symbol === '' ? null : symbol);
  }
}
