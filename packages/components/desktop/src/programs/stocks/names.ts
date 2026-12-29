/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/messages.js';
import type { Pill, Sort } from './library/types.js';
import type { Range } from './market/types.js';

export const RANGE_NAMES: Readonly<Record<Range, readonly [short: Message, long: Message]>> = {
  '1D': ['1D', 'Past Day'],
  '1W': ['1W', 'Past Week'],
  '1M': ['1M', 'Past Month'],
  '3M': ['3M', '3 months'],
  '6M': ['6M', '6 months'],
  YTD: ['YTD', 'Year to Date'],
  '1Y': ['1Y', 'Past Year'],
  '2Y': ['2Y', '2 years'],
  '5Y': ['5Y', '5 years'],
  '10Y': ['10Y', '10 years'],
  ALL: ['ALL', 'All Time'],
};
export const PILL_NAMES: Readonly<Record<Pill, Message>> = {
  price: 'Price Change',
  percent: 'Percentage Change',
  cap: 'Market Cap',
};
export const SORT_NAMES: Readonly<Record<Sort, Message>> = {
  manual: 'Manual',
  price: 'Price Change',
  percent: 'Percentage Change',
  cap: 'Market Cap',
  symbol: 'Symbol',
  name: 'Name',
};
