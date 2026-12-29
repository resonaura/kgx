/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { momentOf, wallAt } from '../../calendar/time/zone.js';
import { DAY, dayBefore, HOUR, lastDay, phaseOf, type Hours } from './hours.js';
import { findSamples, sampleOf, SAMPLES, type Sample } from './listings.js';
import { spansOf, type Span } from './range.js';
import { tellStories } from './stories.js';
import type { Candle, Chart, MarketData, Quote, Range } from './types.js';

/** When the levels of the listings were written down. */
const ANCHOR = Date.UTC(2026, 0, 2) / DAY;
const YEAR = 252;
/** The part of a day of the market that its hours take; the rest are the night and the weekend. */
const HOURS_PART = 0.8;
/** The shortest wave of the price, in days of the market: about ten seconds. */
const SHORTEST = 1 / 2048;
const WAVES = 25;

function seedOf(text: string): number {
  let hash = 0x811c9dc5;
  for (const sign of text) hash = Math.imul(hash ^ (sign.codePointAt(0) ?? 0), 0x01000193);
  return hash >>> 0;
}
/** A number from -1 to 1 that is always the same for the same place. */
function dice(seed: number, place: number): number {
  let mixed = Math.imul(seed ^ (place | 0), 0x9e3779b1);
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0x85ebca6b);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 0xc2b2ae35);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 0x7fffffff - 1;
}

/** Waves of all lengths, the long ones the higher: a walk that is known at every moment at once. */
function walk(seed: number, at: number): number {
  let sum = 0;
  let length = SHORTEST;
  for (let wave = 0; wave < WAVES; wave += 1) {
    const place = at / length;
    const first = Math.floor(place);
    const part = place - first;
    const bend = part * part * (3 - 2 * part);
    const own = (seed + Math.imul(wave + 1, 0x632be5ab)) >>> 0;
    sum += Math.sqrt(length) * (dice(own, first) * (1 - bend) + dice(own, first + 1) * bend);
    length *= 2;
  }
  return sum;
}

/** Days of the market since 1970, and how far this one is. */
function marketTime(hours: Hours, wall: number): number {
  const day = Math.floor(wall / DAY);
  if (hours.always) return wall / DAY;
  const time = wall - day * DAY;
  const weeks = Math.floor((day + 3) / 7);
  const weekday = (((day + 3) % 7) + 7) % 7;
  const count = weeks * 5 + Math.min(weekday, 5);
  if (weekday > 4) return count - (1 - HOURS_PART) / 2;
  if (time < hours.open) return count - (1 - time / hours.open) * (1 - HOURS_PART) * 0.5;
  if (time < hours.close)
    return count + ((time - hours.open) / (hours.close - hours.open)) * HOURS_PART;
  return count + HOURS_PART + ((time - hours.close) / (DAY - hours.close)) * (1 - HOURS_PART) * 0.5;
}

const ANCHORS = new Map<string, number>();
function priceAt(sample: Sample, wall: number): number {
  const { symbol, hours, swing, growth, level } = sample;
  const seed = seedOf(symbol);
  // All of the market goes the same way a little.
  const all = seedOf('market');
  const own = (at: number): number => (walk(seed, at) * 0.86 + walk(all, at) * 0.5) * 0.5;
  const at = marketTime(hours, wall);
  const start = marketTime(hours, ANCHOR * DAY);
  let anchor = ANCHORS.get(symbol);
  if (anchor === undefined) ANCHORS.set(symbol, (anchor = own(start)));
  const years = (at - start) / (hours.always ? 365 : YEAR);
  return level * Math.exp((swing / Math.sqrt(YEAR)) * (own(at) - anchor) + years * growth * 0.8);
}

const LOOKS = 6;
function candleOf(sample: Sample, { from, to }: Span, until: number): Candle {
  const { hours, traded = 0, symbol } = sample;
  const end = Math.min(to, until);
  const open = priceAt(sample, from);
  // At the very end of the hours, not after them.
  const close = priceAt(sample, Math.max(from, end - 1));
  let [high, low] = [Math.max(open, close), Math.min(open, close)];
  for (let look = 1; look < LOOKS; look += 1) {
    const price = priceAt(sample, from + ((end - from) * look) / LOOKS);
    high = Math.max(high, price);
    low = Math.min(low, price);
  }
  const length = marketTime(hours, end - 1) - marketTime(hours, from);
  const part = Math.max(0, length) / (hours.always ? 1 : HOURS_PART);
  const time = (from % DAY) + Math.min(to - from, hours.close - hours.open) / 2;
  const middle = (time - (hours.open + hours.close) / 2) / ((hours.close - hours.open) / 2);
  // There is more trade at the beginning and at the end of a day.
  const shape = part < 0.5 && !hours.always ? 0.62 + 1.14 * middle * middle : 1;
  const luck = 1 + 0.45 * dice(seedOf(symbol) ^ 0x5bd1, Math.floor(from / 60_000));
  const moved = Math.min(3, (Math.abs(high - low) / open) * 12);
  return {
    at: momentOf(from, hours.zone),
    open,
    high,
    low,
    close,
    volume: Math.round(traded * 1e6 * part * shape * luck * (0.85 + moved)),
  };
}

export function simulatedChart(sample: Sample, range: Range, now: number): Chart {
  const { hours, symbol, since, zone } = sample;
  const spans = spansOf(hours, range, now, since);
  const wall = wallAt(now, hours.zone);
  const candles = spans
    .filter(({ from }) => from < wall)
    .map((span) => candleOf(sample, span, wall));
  const [first] = candles;
  const base =
    range === '1D'
      ? priceAt(sample, dayBefore(hours, lastDay(hours, now)) + hours.close - 1)
      : (first?.open ?? 0);
  return { symbol, range, candles, base, room: spans.length, zone };
}

const seen = (sample: Sample, from: number, to: number, steps: number): readonly number[] =>
  Array.from({ length: steps + 1 }, (_, step) =>
    priceAt(sample, from + ((to - from) * step) / steps),
  );

export function simulatedQuote(sample: Sample, now: number): Quote {
  const { hours, shares, earnings, symbol, name, exchange, currency, zone, traded } = sample;
  const phase = phaseOf(hours, now);
  const day = lastDay(hours, now);
  const wall = wallAt(now, hours.zone);
  const opening = day + hours.open;
  const last = Math.min(wall, day + hours.close - 1);
  const price = priceAt(sample, last);
  const today = seen(sample, opening, last, 160);
  const year = [...seen(sample, last - 365 * DAY, last, 260), ...today];
  const gone = (last - opening) / (hours.close - hours.open);
  const luck = 1 + 0.3 * dice(seedOf(symbol), Math.floor(day / DAY));
  return {
    symbol,
    name,
    exchange,
    currency,
    zone,
    price,
    before: priceAt(sample, dayBefore(hours, day) + hours.close - 1),
    open: priceAt(sample, opening),
    high: Math.max(...today),
    low: Math.min(...today),
    volume: traded === undefined ? null : Math.round(traded * 1e6 * gone * luck),
    averageVolume: traded === undefined ? null : traded * 1e6,
    high52: Math.max(...year),
    low52: Math.min(...year),
    marketCap: shares === undefined ? null : shares * 1e6 * price,
    earningsRatio: earnings !== undefined && earnings > 0 ? price / earnings : null,
    earnings: earnings ?? null,
    yield: sample.yield ?? null,
    beta: shares === undefined || hours.always ? null : Math.max(0.3, sample.swing / 0.21),
    phase,
    outside:
      shares !== undefined && hours.late !== undefined && phase !== 'open'
        ? priceAt(sample, phase === 'closed' ? lateOf(hours, day) : wall)
        : null,
    at: phase === 'open' ? now : momentOf(day + hours.close, zone),
  };
}
const lateOf = ({ late = 20 * HOUR }: Hours, day: number): number => day + late - 1;

/** A market that is made up and always the same, for where there is no key to a real one. */
export const simulatedMarket = (now: () => number = Date.now): MarketData => {
  const known = (symbol: string): Sample => {
    const sample = sampleOf(symbol);
    if (!sample) throw new Error(`There is no ${symbol} in the sample market.`);
    return sample;
  };
  return {
    simulated: true,
    every: { quotes: 3000, chart: 9000 },
    find: async (query) => findSamples(query),
    quote: async (symbol) => {
      const sample = sampleOf(symbol);
      return sample ? simulatedQuote(sample, now()) : null;
    },
    chart: async (symbol, range) => simulatedChart(known(symbol), range, now()),
    stories: async (symbols) =>
      tellStories(symbols.length > 0 ? symbols : SAMPLES.map(({ symbol }) => symbol), now()),
  };
};
