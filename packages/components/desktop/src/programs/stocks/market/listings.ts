/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { ALWAYS, FRANKFURT, LONDON, NEW_YORK, TOKYO, type Hours } from './hours.js';
import type { Listing } from './types.js';

/** A listing of the made up market: its name is real, and its price is not. */
export interface Sample extends Listing {
  readonly hours: Hours;
  /** What the made up price is around. */
  readonly level: number;
  /** How much it moves in a year, and how it grows, as parts of the price. */
  readonly swing: number;
  readonly growth: number;
  readonly since: number;
  /** Shares in circulation, in millions; none for an index and a currency. */
  readonly shares?: number;
  readonly earnings?: number;
  readonly yield?: number;
  /** How many are traded in a day, in millions. */
  readonly traded?: number;
}

type Row = readonly [
  symbol: string,
  name: string,
  level: number,
  swing: number,
  growth: number,
  since: number,
  shares?: number,
  earnings?: number,
  yield_?: number,
  traded?: number,
];

const of =
  (exchange: string, currency: string, hours: Hours) =>
  ([
    symbol,
    name,
    level,
    swing,
    growth,
    since,
    shares,
    earnings,
    yielded,
    traded,
  ]: Row): Sample => ({
    symbol,
    name,
    exchange,
    currency,
    zone: hours.zone,
    hours,
    level,
    swing,
    growth,
    since,
    ...(shares === undefined ? {} : { shares }),
    ...(earnings === undefined ? {} : { earnings }),
    ...(yielded === undefined ? {} : { yield: yielded }),
    ...(traded === undefined ? {} : { traded }),
  });

const NASDAQ: readonly Row[] = [
  ['AAPL', 'Apple Inc.', 240, 0.27, 0.16, 1990, 14_900, 7.2, 0.004, 52],
  ['MSFT', 'Microsoft Corporation', 450, 0.24, 0.17, 1990, 7430, 13.1, 0.007, 21],
  ['GOOGL', 'Alphabet Inc.', 210, 0.28, 0.17, 2004, 12_100, 8.9, 0.004, 29],
  ['AMZN', 'Amazon.com, Inc.', 220, 0.32, 0.2, 1997, 10_600, 6.1, undefined, 41],
  ['NVDA', 'NVIDIA Corporation', 165, 0.48, 0.34, 1999, 24_400, 4.1, 0.0003, 190],
  ['META', 'Meta Platforms, Inc.', 640, 0.36, 0.2, 2012, 2520, 25.6, 0.003, 14],
  ['TSLA', 'Tesla, Inc.', 320, 0.56, 0.24, 2010, 3220, 2.2, undefined, 95],
  ['NFLX', 'Netflix, Inc.', 980, 0.36, 0.22, 2002, 426, 24.1, undefined, 3.6],
  ['AMD', 'Advanced Micro Devices, Inc.', 150, 0.5, 0.18, 1990, 1620, 3.4, undefined, 44],
  ['INTC', 'Intel Corporation', 28, 0.4, 0.02, 1990, 4370, 0.4, undefined, 71],
  ['ADBE', 'Adobe Inc.', 420, 0.32, 0.14, 1990, 425, 15.8, undefined, 3.4],
  ['CSCO', 'Cisco Systems, Inc.', 64, 0.22, 0.1, 1990, 3960, 2.6, 0.025, 18],
  ['QCOM', 'QUALCOMM Incorporated', 160, 0.34, 0.12, 1991, 1090, 9.8, 0.021, 8],
  ['AVGO', 'Broadcom Inc.', 230, 0.42, 0.28, 2009, 4700, 4.6, 0.01, 27],
  ['COST', 'Costco Wholesale Corporation', 960, 0.21, 0.16, 1990, 443, 17.4, 0.005, 2.1],
  ['PEP', 'PepsiCo, Inc.', 145, 0.16, 0.06, 1990, 1370, 8, 0.038, 6.4],
  ['SBUX', 'Starbucks Corporation', 92, 0.27, 0.1, 1992, 1140, 3, 0.026, 9.1],
  ['PYPL', 'PayPal Holdings, Inc.', 74, 0.38, 0.05, 2015, 980, 4.4, undefined, 12],
];
const NYSE: readonly Row[] = [
  ['BRK.B', 'Berkshire Hathaway Inc.', 480, 0.17, 0.11, 1996, 2160, 32, undefined, 4.2],
  ['JPM', 'JPMorgan Chase & Co.', 250, 0.24, 0.11, 1990, 2790, 19.6, 0.021, 8.8],
  ['V', 'Visa Inc.', 330, 0.2, 0.15, 2008, 1940, 10.1, 0.007, 6.3],
  ['MA', 'Mastercard Incorporated', 540, 0.21, 0.17, 2006, 912, 14.2, 0.006, 2.6],
  ['WMT', 'Walmart Inc.', 96, 0.19, 0.12, 1990, 8010, 2.5, 0.01, 16],
  ['DIS', 'The Walt Disney Company', 108, 0.27, 0.06, 1990, 1810, 3.1, 0.009, 9.2],
  ['KO', 'The Coca-Cola Company', 68, 0.14, 0.06, 1990, 4300, 2.5, 0.029, 15],
  ['MCD', "McDonald's Corporation", 298, 0.17, 0.1, 1990, 715, 11.5, 0.024, 3.3],
  ['NKE', 'NIKE, Inc.', 74, 0.3, 0.06, 1990, 1480, 2.6, 0.021, 12],
  ['JNJ', 'Johnson & Johnson', 156, 0.15, 0.07, 1990, 2410, 6.6, 0.032, 7.5],
  ['PFE', 'Pfizer Inc.', 26, 0.22, 0.02, 1990, 5670, 1.6, 0.065, 41],
  ['XOM', 'Exxon Mobil Corporation', 112, 0.24, 0.06, 1990, 4340, 7.9, 0.035, 15],
  ['CVX', 'Chevron Corporation', 152, 0.24, 0.06, 1990, 1770, 9, 0.044, 8],
  ['BA', 'The Boeing Company', 182, 0.38, 0.05, 1990, 750, -9.4, undefined, 8.6],
  ['CAT', 'Caterpillar Inc.', 350, 0.28, 0.12, 1990, 478, 21, 0.016, 2.8],
  [
    'IBM',
    'International Business Machines Corporation',
    230,
    0.22,
    0.05,
    1990,
    927,
    6.8,
    0.029,
    4.4,
  ],
  ['ORCL', 'Oracle Corporation', 170, 0.3, 0.14, 1990, 2800, 4.2, 0.011, 10],
  ['CRM', 'Salesforce, Inc.', 290, 0.33, 0.18, 2004, 960, 6.3, 0.006, 6.2],
  ['UBER', 'Uber Technologies, Inc.', 72, 0.4, 0.14, 2019, 2090, 4.6, undefined, 18],
  ['SPOT', 'Spotify Technology S.A.', 560, 0.42, 0.2, 2018, 202, 5.9, undefined, 2],
];
const ARCA: readonly Row[] = [
  ['SPY', 'SPDR S&P 500 ETF Trust', 590, 0.16, 0.09, 1993, 1040, undefined, 0.012, 58],
  ['VTI', 'Vanguard Total Stock Market ETF', 290, 0.16, 0.09, 2001, 1570, undefined, 0.013, 3.4],
];
const OF_NASDAQ: readonly Row[] = [
  ['QQQ', 'Invesco QQQ Trust', 510, 0.2, 0.13, 1999, 640, undefined, 0.006, 36],
  ['^IXIC', 'NASDAQ Composite', 19_200, 0.2, 0.11, 1990, undefined, undefined, undefined, 6200],
];

export const SAMPLES: readonly Sample[] = [
  ...[['^DJI', 'Dow Jones Industrial Average', 42_800, 0.15, 0.07, 1990] as const].map(
    of('DJI', 'USD', NEW_YORK),
  ),
  ...[['^GSPC', 'S&P 500', 5900, 0.16, 0.08, 1990] as const].map(of('SNP', 'USD', NEW_YORK)),
  ...NASDAQ.map(of('NASDAQ', 'USD', NEW_YORK)),
  ...OF_NASDAQ.map(of('NASDAQ', 'USD', NEW_YORK)),
  ...NYSE.map(of('NYSE', 'USD', NEW_YORK)),
  ...ARCA.map(of('NYSE Arca', 'USD', NEW_YORK)),
  ...[['^FTSE', 'FTSE 100', 8300, 0.13, 0.03, 1990] as const].map(of('LSE', 'GBP', LONDON)),
  ...(
    [
      ['^GDAXI', 'DAX', 19_800, 0.17, 0.07, 1990],
      ['SAP.DE', 'SAP SE', 235, 0.26, 0.12, 1994, 1170, 4.2, 0.009, 1.7],
      ['SIE.DE', 'Siemens AG', 190, 0.25, 0.08, 1996, 790, 10.4, 0.026, 1.1],
      ['VOW3.DE', 'Volkswagen AG', 92, 0.3, 0.03, 1998, 501, 21, 0.09, 1.2],
    ] as const
  ).map(of('XETRA', 'EUR', FRANKFURT)),
  ...(
    [
      ['^N225', 'Nikkei 225', 38_900, 0.2, 0.04, 1990],
      ['7203.T', 'Toyota Motor Corporation', 2650, 0.24, 0.06, 1999, 13_050, 330, 0.03, 26],
      ['6758.T', 'Sony Group Corporation', 3100, 0.29, 0.09, 1999, 6010, 178, 0.006, 14],
      ['7974.T', 'Nintendo Co., Ltd.', 8900, 0.29, 0.12, 1999, 1164, 247, 0.015, 5.6],
    ] as const
  ).map(of('TSE', 'JPY', TOKYO)),
  ...(
    [
      ['BTC-USD', 'Bitcoin USD', 97_000, 0.55, 0.45, 2014, 19.8, undefined, undefined, 0.42],
      ['ETH-USD', 'Ethereum USD', 3400, 0.65, 0.4, 2017, 120.4, undefined, undefined, 9],
    ] as const
  ).map(of('CCC', 'USD', ALWAYS)),
];

const BY_SYMBOL: ReadonlyMap<string, Sample> = new Map(SAMPLES.map((one) => [one.symbol, one]));
export const sampleOf = (symbol: string): Sample | undefined => BY_SYMBOL.get(symbol);

/** What begins with the words comes before what only has them. */
export function findSamples(query: string): readonly Sample[] {
  const wanted = query.trim().toLowerCase();
  if (wanted === '') return [];
  const rank = ({ symbol, name }: Sample): number => {
    const [short, long] = [symbol.toLowerCase().replace('^', ''), name.toLowerCase()];
    if (short === wanted) return 0;
    if (short.startsWith(wanted)) return 1;
    if (long.split(/\s+/).some((word) => word.startsWith(wanted))) return 2;
    return long.includes(wanted) ? 3 : 4;
  };
  return SAMPLES.map((one) => ({ one, at: rank(one) }))
    .filter(({ at }) => at < 4)
    .toSorted((one, other) => one.at - other.at)
    .map(({ one }) => one);
}
