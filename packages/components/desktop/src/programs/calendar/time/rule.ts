/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { momentOf, readWall, wallAt, writeDay, writeWall } from './zone.js';

export const FREQUENCIES = [
  'yearly',
  'monthly',
  'weekly',
  'daily',
  'hourly',
  'minutely',
  'secondly',
] as const;
export type Frequency = (typeof FREQUENCIES)[number];

/** A day of the week, from Sunday; with `nth` only the first, the second or, for -1, the last one. */
export interface RuleDay {
  readonly day: number;
  readonly nth?: number;
}

/** How something comes again: `RRULE` of RFC 5545. */
export interface Rule {
  readonly every: Frequency;
  readonly interval: number;
  readonly count?: number;
  /** The last wall time that still belongs to it, in the zone of the event. */
  readonly until?: string;
  readonly months?: readonly number[];
  readonly weeks?: readonly number[];
  readonly yearDays?: readonly number[];
  readonly monthDays?: readonly number[];
  readonly days?: readonly RuleDay[];
  readonly hours?: readonly number[];
  readonly minutes?: readonly number[];
  readonly seconds?: readonly number[];
  /** Which ones of a year, a month or so on are taken; from the end when below zero. */
  readonly positions?: readonly number[];
  /** The day that weeks begin with, from Sunday. */
  readonly weekStart: number;
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
/** Each list by its name there, with its bounds; below zero counts from the end where it may. */
const LISTS = [
  ['BYMONTH', 'months', 1, 12, false],
  ['BYWEEKNO', 'weeks', 1, 53, true],
  ['BYYEARDAY', 'yearDays', 1, 366, true],
  ['BYMONTHDAY', 'monthDays', 1, 31, true],
  ['BYHOUR', 'hours', 0, 23, false],
  ['BYMINUTE', 'minutes', 0, 59, false],
  ['BYSECOND', 'seconds', 0, 59, false],
  ['BYSETPOS', 'positions', 1, 366, true],
] as const;

const whole = (text: string | undefined): number =>
  text !== undefined && /^[+-]?\d{1,9}$/.test(text) ? Number(text) : Number.NaN;

/** `20261224` and `20261224T100000`, as they are written in calendars. */
export function readStamp(text: string): string | null {
  const found = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)Z?)?$/.exec(text);
  if (!found) return null;
  const [, year, month, day, hour, minute, second] = found;
  const date = `${year}-${month}-${day}`;
  const written =
    hour === undefined ? date : `${date}T${hour}:${minute}:${second === '60' ? '59' : second}`;
  return readWall(written) === null ? null : written;
}
export const writeStamp = (text: string): string => text.replaceAll(/[-:]/g, '');

function readDays(text: string): readonly RuleDay[] | null {
  const days: RuleDay[] = [];
  for (const part of text.split(',')) {
    const [, nth, name = ''] = /^([+-]?\d{1,2})?([A-Z]{2})$/.exec(part) ?? [];
    const day = DAYS.indexOf(name);
    if (day < 0 || (nth !== undefined && Number(nth) === 0)) return null;
    days.push({ day, ...(nth === undefined ? {} : { nth: Number(nth) }) });
  }
  return days;
}

/** Reads a rule; null where any part of it is not understood, for it would mean other days. */
export function readRule(text: string, zone: string | null): Rule | null {
  const parts = new Map<string, string>();
  for (const part of text.trim().toUpperCase().split(';')) {
    const [name = '', value] = part.split('=');
    if (part === '') continue;
    if (value === undefined || parts.has(name)) return null;
    parts.set(name, value);
  }
  const every = FREQUENCIES.find((one) => one.toUpperCase() === parts.get('FREQ'));
  parts.delete('FREQ');
  if (!every) return null;
  const rule: { -readonly [Key in keyof Rule]: Rule[Key] } = { every, interval: 1, weekStart: 1 };
  for (const [name, value] of parts) {
    const list = LISTS.find(([one]) => one === name);
    if (list) {
      const [, key, low, high, both] = list;
      const numbers = value.split(',').map(whole);
      const fits = (one: number): boolean =>
        (one >= low && one <= high) || (both && -one >= low && -one <= high);
      if (!numbers.every(fits)) return null;
      rule[key] = numbers.toSorted((a, b) => a - b);
    } else if (name === 'INTERVAL' || name === 'COUNT') {
      const count = whole(value);
      if (!(count >= 1)) return null;
      if (name === 'COUNT') rule.count = count;
      else rule.interval = count;
    } else if (name === 'UNTIL') {
      const until = readStamp(value);
      if (until === null) return null;
      rule.until =
        value.endsWith('Z') && zone !== null
          ? writeWall(wallAt(readWall(until) ?? 0, zone))
          : until;
    } else if (name === 'BYDAY') {
      const days = readDays(value);
      if (!days) return null;
      rule.days = days;
    } else if (name === 'WKST') {
      rule.weekStart = DAYS.indexOf(value);
      if (rule.weekStart < 0) return null;
    } else return null;
  }
  return rule;
}

/** Writes a rule. `allDay` events end on a day, those with a zone at a moment. */
export function writeRule(rule: Rule, zone: string | null, allDay: boolean): string {
  const parts = [`FREQ=${rule.every.toUpperCase()}`];
  if (rule.interval !== 1) parts.push(`INTERVAL=${rule.interval}`);
  if (rule.count !== undefined) parts.push(`COUNT=${rule.count}`);
  if (rule.until !== undefined) {
    const last = lastOf(rule.until);
    parts.push(
      `UNTIL=${
        allDay
          ? writeStamp(writeDay(last))
          : zone === null
            ? writeStamp(writeWall(last))
            : `${writeStamp(writeWall(momentOf(last, zone)))}Z`
      }`,
    );
  }
  for (const [name, key] of LISTS) if (rule[key]) parts.push(`${name}=${rule[key].join(',')}`);
  if (rule.days)
    parts.push(`BYDAY=${rule.days.map(({ day, nth }) => `${nth ?? ''}${DAYS[day]}`).join(',')}`);
  if (rule.weekStart !== 1) parts.push(`WKST=${DAYS[rule.weekStart]}`);
  return parts.join(';');
}

/** The last wall time of an end; a day without a time is meant whole. */
export const lastOf = (until: string): number =>
  (readWall(until) ?? 0) + (until.length === 10 ? 86_399_000 : 0);
