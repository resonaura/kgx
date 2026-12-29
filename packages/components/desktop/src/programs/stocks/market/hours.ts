/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DAY, dayOf, HOUR, MINUTE, momentOf, wallAt, weekdayOf } from '../../calendar/time/zone.js';
import type { Phase } from './types.js';

/** When a market trades, in its own time. */
export interface Hours {
  readonly zone: string;
  readonly open: number;
  readonly close: number;
  /** Trades around the clock on every day. */
  readonly always?: boolean;
  /** Before and after the hours there is trade as well. */
  readonly early?: number;
  readonly late?: number;
}

export const NEW_YORK: Hours = {
  zone: 'America/New_York',
  open: 9.5 * HOUR,
  close: 16 * HOUR,
  early: 4 * HOUR,
  late: 20 * HOUR,
};
export const LONDON: Hours = { zone: 'Europe/London', open: 8 * HOUR, close: 16.5 * HOUR };
export const FRANKFURT: Hours = { zone: 'Europe/Berlin', open: 9 * HOUR, close: 17.5 * HOUR };
export const TOKYO: Hours = { zone: 'Asia/Tokyo', open: 9 * HOUR, close: 15.5 * HOUR };
export const ALWAYS: Hours = { zone: 'UTC', open: 0, close: DAY, always: true };

export const isWeekend = (day: number): boolean => weekdayOf(day) % 6 === 0;
export const tradesOn = (hours: Hours, day: number): boolean =>
  hours.always === true || !isWeekend(day);

/** The day of the market before this one. */
export function dayBefore(hours: Hours, day: number): number {
  let before = day - DAY;
  while (!tradesOn(hours, before)) before -= DAY;
  return before;
}
export const openingOf = (hours: Hours, day: number): number =>
  momentOf(day + hours.open, hours.zone);
export const closingOf = (hours: Hours, day: number): number =>
  hours.always ? day + DAY : momentOf(day + hours.close, hours.zone);

/** The last day on which the market opened, at this moment. */
export function lastDay(hours: Hours, now: number): number {
  const wall = wallAt(now, hours.zone);
  const day = dayOf(wall);
  return tradesOn(hours, day) && wall - day >= hours.open ? day : dayBefore(hours, day);
}

export function phaseOf(hours: Hours, now: number): Phase {
  if (hours.always) return 'open';
  const wall = wallAt(now, hours.zone);
  const day = dayOf(wall);
  const time = wall - day;
  if (!tradesOn(hours, day)) return 'closed';
  if (time >= hours.open && time < hours.close) return 'open';
  if (hours.early !== undefined && time >= hours.early && time < hours.open) return 'pre';
  if (hours.late !== undefined && time >= hours.close && time < hours.late) return 'after';
  return 'closed';
}

/** The hours of the places that other sources name. */
export const HOURS_OF_ZONE: Readonly<Record<string, Hours>> = Object.fromEntries(
  [NEW_YORK, LONDON, FRANKFURT, TOKYO].map((hours) => [hours.zone, hours]),
);
export { DAY, HOUR, MINUTE };
