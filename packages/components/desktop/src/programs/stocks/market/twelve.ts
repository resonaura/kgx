/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DAY, momentOf, readWall } from '../../calendar/time/zone.js';
import { HOURS_OF_ZONE, NEW_YORK } from './hours.js';
import type { Candle, Chart, Listing, MarketData, Quote, Range } from './types.js';

export const TWELVE_NAME = 'Twelve Data';
export const TWELVE_PLACE = 'https://twelvedata.com';
const API = 'https://api.twelvedata.com';
/** What the plan without money lets one ask in a minute. */
const A_MINUTE = 8;
const MINUTE = 60_000;

export type Refusal = 'key' | 'limit' | 'plan' | 'other';
export class MarketError extends Error {
  constructor(
    readonly refusal: Refusal,
    message: string,
  ) {
    super(message);
  }
}

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
/** Numbers come as texts. */
function number(value: unknown): number | null {
  const found = typeof value === 'string' && value !== '' ? Number(value) : value;
  return typeof found === 'number' && Number.isFinite(found) ? found : null;
}

/** The names under which this source knows what others name otherwise. */
const NAMES: Readonly<Record<string, string>> = {
  '^GSPC': 'SPX',
  '^DJI': 'DJI',
  '^IXIC': 'IXIC',
  'BTC-USD': 'BTC/USD',
  'ETH-USD': 'ETH/USD',
};
const nameOf = (symbol: string): string => NAMES[symbol] ?? symbol;

const ASKED: Readonly<Record<Range, readonly [interval: string, count: number]>> = {
  '1D': ['5min', 78],
  '1W': ['30min', 65],
  '1M': ['1h', 154],
  '3M': ['1day', 64],
  '6M': ['1day', 127],
  YTD: ['1day', 262],
  '1Y': ['1day', 252],
  '2Y': ['1day', 504],
  '5Y': ['1week', 260],
  '10Y': ['1week', 520],
  ALL: ['1month', 5000],
};

export function readQuote(value: unknown, symbol: string, at: number): Quote | null {
  const told = fields(value);
  const price = number(told.close);
  const before = number(told.previous_close);
  if (price === null || before === null) return null;
  const year = fields(told.fifty_two_week);
  return {
    symbol,
    name: text(told.name) || symbol,
    exchange: text(told.exchange),
    currency: text(told.currency) || 'USD',
    zone: NEW_YORK.zone,
    price,
    before,
    open: number(told.open),
    high: number(told.high),
    low: number(told.low),
    volume: number(told.volume),
    averageVolume: number(told.average_volume),
    high52: number(year.high),
    low52: number(year.low),
    marketCap: null,
    earningsRatio: null,
    earnings: null,
    yield: null,
    beta: null,
    phase: told.is_market_open === true ? 'open' : 'closed',
    outside: null,
    at: (number(told.last_quote_at) ?? number(told.timestamp) ?? at / 1000) * 1000,
  };
}

function readCandle(value: unknown, zone: string): readonly Candle[] {
  const told = fields(value);
  const wall = readWall(text(told.datetime).replace(' ', 'T'));
  const [open, high, low, close] = [told.open, told.high, told.low, told.close].map(number);
  if (wall === null || open == null || high == null || low == null || close == null) return [];
  // A day is told without a time.
  const time = wall % DAY === 0 ? wall + (HOURS_OF_ZONE[zone] ?? NEW_YORK).open : wall;
  return [{ at: momentOf(time, zone), open, high, low, close, volume: number(told.volume) ?? 0 }];
}

export function readChart(value: unknown, symbol: string, range: Range, before: number): Chart {
  const told = fields(value);
  const zone = text(fields(told.meta).exchange_timezone) || NEW_YORK.zone;
  const all = list(told.values)
    .flatMap((one) => readCandle(one, zone))
    .toSorted((one, other) => one.at - other.at);
  const dayAt = (at: number): string =>
    new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(at);
  const last = all.at(-1);
  const year = last && new Date(last.at).getUTCFullYear();
  const candles = all.filter(({ at }) =>
    last === undefined
      ? false
      : range === '1D'
        ? dayAt(at) === dayAt(last.at)
        : range !== 'YTD' || new Date(at).getUTCFullYear() === year,
  );
  const hours = HOURS_OF_ZONE[zone];
  const whole = hours ? Math.round((hours.close - hours.open) / (5 * MINUTE)) : 0;
  return {
    symbol,
    range,
    candles,
    base: range === '1D' ? before : (candles[0]?.open ?? before),
    room: range === '1D' ? Math.max(whole, candles.length) : candles.length,
    zone,
  };
}

export function readListings(value: unknown): readonly Listing[] {
  return list(fields(value).data).flatMap((one) => {
    const told = fields(one);
    const symbol = text(told.symbol);
    return symbol === ''
      ? []
      : [
          {
            symbol,
            name: text(told.instrument_name) || symbol,
            exchange: text(told.exchange),
            currency: text(told.currency) || 'USD',
            zone: text(told.exchange_timezone) || NEW_YORK.zone,
          },
        ];
  });
}

/** Lets only so many through in a minute; the others wait their turn. */
class Gate {
  private readonly went: number[] = [];
  private last: Promise<void> = Promise.resolve();
  constructor(
    private readonly now: () => number,
    private readonly wait: (ms: number) => Promise<void>,
  ) {}
  pass(): Promise<void> {
    this.last = this.last.then(async () => {
      while (this.went[0] !== undefined && this.went[0] <= this.now() - MINUTE) this.went.shift();
      const [first] = this.went;
      if (first !== undefined && this.went.length >= A_MINUTE) {
        await this.wait(first + MINUTE - this.now());
        this.went.shift();
      }
      this.went.push(this.now());
    });
    return this.last;
  }
}

export interface TwelveOptions {
  readonly key: string;
  readonly fetch?: typeof fetch;
  readonly now?: () => number;
  readonly wait?: (ms: number) => Promise<void>;
}

/** Real prices, for a person with a key of their own to this service. */
export function twelveMarket({
  key,
  fetch: get = (...given) => fetch(...given),
  now = Date.now,
  wait = (ms) => new Promise((done) => setTimeout(done, ms)),
}: TwelveOptions): MarketData {
  const gate = new Gate(now, wait);
  const closes = new Map<string, number>();
  const ask = async (
    path: string,
    given: Readonly<Record<string, string>>,
    signal: AbortSignal,
  ): Promise<unknown> => {
    await gate.pass();
    signal.throwIfAborted();
    const answer = await get(`${API}/${path}?${String(new URLSearchParams(given))}`, {
      headers: { authorization: `apikey ${key}` },
      signal,
    });
    const told: unknown = await answer.json().catch(() => null);
    const { status, code, message } = fields(told);
    if (answer.ok && status !== 'error') return told;
    const failure = typeof code === 'number' ? code : answer.status;
    // 404: nobody knows this symbol, or not on this plan.
    if (failure === 404) return null;
    const refusal: Refusal =
      failure === 401 ? 'key' : failure === 429 ? 'limit' : failure === 403 ? 'plan' : 'other';
    throw new MarketError(refusal, text(message) || `${TWELVE_NAME}: ${failure}`);
  };
  const quote: MarketData['quote'] = async (symbol, signal) => {
    const found = readQuote(await ask('quote', { symbol: nameOf(symbol) }, signal), symbol, now());
    if (found) closes.set(symbol, found.before);
    return found;
  };
  return {
    simulated: false,
    // A list of ten has to do with 800 a day.
    every: { quotes: 10 * MINUTE, chart: 30 * MINUTE },
    find: async (query, signal) =>
      readListings(await ask('symbol_search', { symbol: query, outputsize: '20' }, signal)),
    quote,
    chart: async (symbol, range, signal) => {
      const before = closes.get(symbol) ?? (await quote(symbol, signal))?.before ?? 0;
      const [interval, count] = ASKED[range];
      const start = range === 'YTD' ? `${new Date(now()).getUTCFullYear()}-01-01` : undefined;
      const told = await ask(
        'time_series',
        {
          symbol: nameOf(symbol),
          interval,
          ...(start === undefined ? { outputsize: String(count) } : { start_date: start }),
        },
        signal,
      );
      return readChart(told, symbol, range, before);
    },
  };
}
