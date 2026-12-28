/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { TIME_LOCALE, type TimeLocale } from '../../../locale/state.js';
import { wallFormat } from '../../../locale/system.js';
import { DAY, readWall } from '../time/zone.js';
import { lastOf, type Frequency, type Rule } from '../time/rule.js';
import type { Happening } from './types.js';

const UNITS: Readonly<Record<Frequency, string>> = {
  yearly: 'year',
  monthly: 'month',
  weekly: 'week',
  daily: 'day',
  hourly: 'hour',
  minutely: 'minute',
  secondly: 'second',
};
const NTH: Readonly<Record<number, string>> = {
  1: 'first',
  2: 'second',
  3: 'third',
  4: 'fourth',
  5: 'fifth',
  [-1]: 'last',
  [-2]: 'last but one',
};
export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** The words of a time on a wall, in the language of the person. */
export const say = (
  wall: number,
  options: Intl.DateTimeFormatOptions,
  system: TimeLocale = TIME_LOCALE,
): string => wallFormat(system, options).format(wall);

/** A rule in words: "Every 2 weeks on Monday, Thursday". */
export function ruleWords(rule: Rule, system?: TimeLocale): string {
  const { every, interval, days, monthDays, count, until } = rule;
  const unit = UNITS[every];
  const parts = [interval === 1 ? `Every ${unit}` : `Every ${interval} ${unit}s`];
  if (days)
    parts.push(
      `on ${days
        .map(({ day, nth }) => {
          const name = DAY_NAMES[day] ?? '';
          return nth === undefined ? name : `the ${NTH[nth] ?? `${nth}.`} ${name}`;
        })
        .join(', ')}`,
    );
  if (monthDays)
    parts.push(`on day ${monthDays.map((day) => (day === -1 ? 'last' : day)).join(', ')}`);
  if (count !== undefined) parts.push(count === 1 ? 'once' : `${count} times`);
  if (until !== undefined)
    parts.push(`until ${say(lastOf(until), { dateStyle: 'medium' }, system)}`);
  return parts.join(' ');
}

/** When something is: "Friday, December 25, 10:00 – 11:00 AM". */
export function spanWords(
  start: number,
  end: number,
  { allDay }: Pick<Happening, 'allDay'>,
  system: TimeLocale = TIME_LOCALE,
): string {
  const last = allDay ? end - DAY : end;
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(allDay ? {} : { hour: 'numeric', minute: '2-digit' }),
  };
  const format = wallFormat(system, options);
  return last > start ? format.formatRange(start, last) : format.format(start);
}

export function alarmWords(before: number): string {
  if (before === 0) return 'At time of event';
  const [size, unit] =
    Math.abs(before) % 10_080 === 0
      ? [before / 10_080, 'week']
      : Math.abs(before) % 1440 === 0
        ? [before / 1440, 'day']
        : Math.abs(before) % 60 === 0
          ? [before / 60, 'hour']
          : [before, 'minute'];
  const count = Math.abs(size);
  return `${count} ${unit}${count === 1 ? '' : 's'} ${before > 0 ? 'before' : 'after'}`;
}

/** Whether something has all of these words in its texts. */
export function hasWords(what: Happening, query: string): boolean {
  const text = `${what.title}\n${what.place}\n${what.text}`.toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export const isWall = (text: string): boolean => readWall(text) !== null;
