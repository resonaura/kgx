/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { wallAt } from '../../calendar/time/zone.js';
import { DAY, dayBefore, lastDay, MINUTE, tradesOn, type Hours } from './hours.js';
import type { Range } from './types.js';

/** How long one candle of a range is: minutes of the day of the market, or whole days. */
export type Step =
  | { readonly kind: 'minutes'; readonly minutes: number }
  | { readonly kind: 'days' }
  | { readonly kind: 'weeks' }
  | { readonly kind: 'months' };

const minutes = (count: number): Step => ({ kind: 'minutes', minutes: count });
export const STEPS: Readonly<Record<Range, Step>> = {
  '1D': minutes(2),
  '1W': minutes(15),
  '1M': minutes(60),
  '3M': { kind: 'days' },
  '6M': { kind: 'days' },
  YTD: { kind: 'days' },
  '1Y': { kind: 'days' },
  '2Y': { kind: 'days' },
  '5Y': { kind: 'weeks' },
  '10Y': { kind: 'weeks' },
  ALL: { kind: 'months' },
};

const MONTHS: Readonly<Partial<Record<Range, number>>> = {
  '1M': 1,
  '3M': 3,
  '6M': 6,
  '1Y': 12,
  '2Y': 24,
  '5Y': 60,
  '10Y': 120,
};

/** The same day of a month before; its last day where it has none so late. */
export function monthsBefore(day: number, months: number): number {
  const date = new Date(day);
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth() - months];
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(date.getUTCDate(), last));
}

/** The first day of a range that ends with this one, as days of the market. */
export function firstDay(hours: Hours, last: number, range: Range, since: number): number {
  const months = MONTHS[range];
  let day = last;
  if (range === '1W') for (let back = 0; back < 4; back += 1) day = dayBefore(hours, day);
  else if (range === 'YTD') day = Date.UTC(new Date(last).getUTCFullYear(), 0, 1);
  else if (range === 'ALL') day = Date.UTC(since, 0, 1);
  else if (months !== undefined) day = Math.max(monthsBefore(last, months), Date.UTC(since, 0, 1));
  while (!tradesOn(hours, day)) day += DAY;
  return Math.min(day, last);
}

/** A stretch of the market: from the time of one day to that of another, of the wall. */
export interface Span {
  readonly from: number;
  readonly to: number;
}

/** The stretches that a range is drawn of, also those that are still to come today. */
export function spansOf(hours: Hours, range: Range, now: number, since: number): readonly Span[] {
  const last = lastDay(hours, now);
  const first = firstDay(hours, last, range, since);
  const step = STEPS[range];
  const spans: Span[] = [];
  const days: number[] = [];
  for (let day = first; day <= last; day += DAY) if (tradesOn(hours, day)) days.push(day);
  if (step.kind === 'minutes') {
    const length = step.minutes * MINUTE;
    for (const day of days)
      for (let time = hours.open; time < hours.close; time += length)
        spans.push({ from: day + time, to: day + Math.min(time + length, hours.close) });
    return spans;
  }
  const group = (day: number): number => {
    if (step.kind === 'days') return day;
    const date = new Date(day);
    // Weeks begin on Monday; 1970 began on a Thursday.
    return step.kind === 'weeks'
      ? Math.floor((day / DAY + 3) / 7)
      : date.getUTCFullYear() * 12 + date.getUTCMonth();
  };
  let begun: number | null = null;
  for (const [index, day] of days.entries()) {
    begun ??= day;
    const next = days[index + 1];
    if (next !== undefined && group(next) === group(day)) continue;
    spans.push({ from: begun + hours.open, to: day + hours.close });
    begun = null;
  }
  return spans;
}

export const wallNow = (hours: Hours, now: number): number => wallAt(now, hours.zone);
