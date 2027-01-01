/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { HOURS_OF_ZONE, NEW_YORK } from './hours.js';
import type { Candle, Chart, Listing, MarketData, Phase, Quote, Range } from './types.js';

const CHART_API = 'https://query1.finance.yahoo.com/v8/finance/chart';
const SEARCH_API = 'https://query1.finance.yahoo.com/v1/finance/search';
const HEADERS: Readonly<Record<string, string>> = {
  Accept: 'application/json',
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
};
const MINUTE = 60_000;

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const RANGE_MAP: Readonly<Record<Range, readonly [range: string, interval: string]>> = {
  '1D': ['1d', '5m'],
  '1W': ['5d', '15m'],
  '1M': ['1mo', '1h'],
  '3M': ['3mo', '1d'],
  '6M': ['6mo', '1d'],
  YTD: ['ytd', '1d'],
  '1Y': ['1y', '1d'],
  '2Y': ['2y', '1d'],
  '5Y': ['5y', '1wk'],
  '10Y': ['10y', '1wk'],
  ALL: ['max', '1mo'],
};

function phaseOf(meta: Fields, nowSec: number): Phase {
  const periods = fields(meta.currentTradingPeriod);
  const inPeriod = (key: string): boolean => {
    const p = fields(periods[key]);
    const start = num(p.start);
    const end = num(p.end);
    return start !== null && end !== null && nowSec >= start && nowSec <= end;
  };
  if (inPeriod('regular')) return 'open';
  if (inPeriod('pre')) return 'pre';
  if (inPeriod('post')) return 'after';
  return 'closed';
}

function parseCandles(result: Fields): readonly Candle[] {
  const timestamps = list(result.timestamp);
  const quote = fields(list(fields(result.indicators).quote)[0]);
  const opens = list(quote.open);
  const highs = list(quote.high);
  const lows = list(quote.low);
  const closes = list(quote.close);
  const volumes = list(quote.volume);
  const out: Candle[] = [];
  for (let i = 0; i < timestamps.length; i += 1) {
    const ts = num(timestamps[i]);
    const close = num(closes[i]);
    if (ts === null || close === null) continue;
    const open = num(opens[i]) ?? close;
    const high = num(highs[i]) ?? Math.max(open, close);
    const low = num(lows[i]) ?? Math.min(open, close);
    const volume = num(volumes[i]) ?? 0;
    out.push({ at: ts * 1000, open, high, low, close, volume });
  }
  return out;
}

export function readYahooQuote(payload: unknown, requestedSymbol: string, now: number): Quote | null {
  const result = fields(list(fields(fields(payload).chart).result)[0]);
  const meta = fields(result.meta);
  const price = num(meta.regularMarketPrice);
  if (price === null) return null;
  const before = num(meta.chartPreviousClose) ?? num(meta.previousClose) ?? price;
  const candles = parseCandles(result);
  const first = candles[0];
  const zone = text(meta.exchangeTimezoneName) || NEW_YORK.zone;
  return {
    symbol: requestedSymbol,
    name: text(meta.longName) || text(meta.shortName) || requestedSymbol,
    exchange: text(meta.fullExchangeName) || text(meta.exchangeName),
    currency: text(meta.currency) || 'USD',
    zone,
    price,
    before,
    open: first?.open ?? null,
    high: num(meta.regularMarketDayHigh),
    low: num(meta.regularMarketDayLow),
    volume: num(meta.regularMarketVolume),
    averageVolume: null,
    high52: num(meta.fiftyTwoWeekHigh),
    low52: num(meta.fiftyTwoWeekLow),
    marketCap: null,
    earningsRatio: null,
    earnings: null,
    yield: null,
    beta: null,
    phase: phaseOf(meta, Math.floor(now / 1000)),
    outside: null,
    at: (num(meta.regularMarketTime) ?? Math.floor(now / 1000)) * 1000,
  };
}

export function readYahooChart(payload: unknown, requestedSymbol: string, range: Range): Chart {
  const result = fields(list(fields(fields(payload).chart).result)[0]);
  const meta = fields(result.meta);
  const zone = text(meta.exchangeTimezoneName) || NEW_YORK.zone;
  const candles = parseCandles(result);
  const before = num(meta.chartPreviousClose) ?? num(meta.previousClose) ?? candles[0]?.open ?? 0;
  const hours = HOURS_OF_ZONE[zone];
  const whole = hours ? Math.round((hours.close - hours.open) / (5 * MINUTE)) : 78;
  return {
    symbol: requestedSymbol,
    range,
    candles,
    base: range === '1D' ? before : (candles[0]?.open ?? before),
    room: range === '1D' ? Math.max(whole, candles.length) : candles.length,
    zone,
  };
}

export function readYahooSearch(payload: unknown): readonly Listing[] {
  const quotes = list(fields(payload).quotes);
  const out: Listing[] = [];
  for (const raw of quotes) {
    const item = fields(raw);
    const symbol = text(item.symbol);
    if (!symbol) continue;
    const type = text(item.quoteType);
    if (type && !['EQUITY', 'ETF', 'INDEX', 'CRYPTOCURRENCY', 'CURRENCY', 'FUTURE', 'MUTUALFUND'].includes(type)) {
      continue;
    }
    out.push({
      symbol,
      name: text(item.longname) || text(item.shortname) || symbol,
      exchange: text(item.exchDisp) || text(item.exchange),
      currency: text(item.currency) || 'USD',
      zone: NEW_YORK.zone,
    });
  }
  return out;
}

/**
 * Live market data backed by public Yahoo Finance JSON endpoints — requires zero API keys.
 * Shares a short in-memory cache between `quote(symbol)` and `chart(symbol, '1D')` so opening a
 * ticker makes only one network request for both price and intraday sparkline.
 */
export function yahooMarket(
  get: typeof fetch = (...given) => fetch(...given),
  now: () => number = Date.now,
): MarketData {
  const dayCache = new Map<string, { readonly at: number; readonly payload: unknown }>();

  const fetchChartPayload = async (
    symbol: string,
    range: Range,
    signal: AbortSignal,
  ): Promise<unknown> => {
    const [r, interval] = RANGE_MAP[range];
    if (range === '1D') {
      const hit = dayCache.get(symbol);
      if (hit && now() - hit.at < 20_000) return hit.payload;
    }
    const url = `${CHART_API}/${encodeURIComponent(symbol)}?range=${r}&interval=${interval}&includePrePost=false`;
    const res = await get(url, { headers: HEADERS, signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Yahoo Finance ${res.status}`);
    const payload: unknown = await res.json();
    if (range === '1D') dayCache.set(symbol, { at: now(), payload });
    return payload;
  };

  return {
    simulated: false,
    every: { quotes: 45_000, chart: 2 * MINUTE },
    find: async (query, signal) => {
      const clean = query.trim();
      if (!clean) return [];
      const url = `${SEARCH_API}?q=${encodeURIComponent(clean)}&quotesCount=15&newsCount=0`;
      const res = await get(url, { headers: HEADERS, signal });
      if (!res.ok) return [];
      return readYahooSearch(await res.json());
    },
    quote: async (symbol, signal) => {
      const payload = await fetchChartPayload(symbol, '1D', signal);
      return payload ? readYahooQuote(payload, symbol, now()) : null;
    },
    chart: async (symbol, range, signal) => {
      const payload = await fetchChartPayload(symbol, range, signal);
      return readYahooChart(payload, symbol, range);
    },
  };
}
