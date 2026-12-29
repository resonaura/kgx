/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { TIME_LOCALE, type TimeLocale } from '../../../locale/state.js';
import { say as tell, type Message } from '../../../locale/messages.js';
import { systemLocale, wallFormat } from '../../../locale/system.js';
import { DAY, readWall } from '../time/zone.js';
import { lastOf, type Frequency, type Rule } from '../time/rule.js';
import type { Happening } from './types.js';

type Unit = 'year' | 'month' | 'week' | 'day' | 'hour' | 'minute' | 'second';
const EACH: Readonly<Record<Frequency, readonly [Message, Unit]>> = {
  yearly: ['Every Year', 'year'],
  monthly: ['Every Month', 'month'],
  weekly: ['Every Week', 'week'],
  daily: ['Every Day', 'day'],
  hourly: ['Every Hour', 'hour'],
  minutely: ['Every Minute', 'minute'],
  secondly: ['Every Second', 'second'],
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

/** "2 weeks", with the ending that the language gives to the number. */
const amountOf = (system: TimeLocale, count: number, unit: Unit): string =>
  new Intl.NumberFormat(systemLocale(system), {
    style: 'unit',
    unit,
    unitDisplay: 'long',
  }).format(count);

/** A Sunday, from which the days of a week are named. */
const SUNDAY = Date.UTC(2026, 0, 4);

/** A rule in words: "Every 2 weeks · Monday, Thursday". */
export function ruleWords(rule: Rule, system: TimeLocale = TIME_LOCALE): string {
  const { every, interval, days, monthDays, count, until } = rule;
  const t = (key: Message, values?: Readonly<Record<string, string | number>>): string =>
    tell(system.preferredLanguages, key, values);
  const [one, unit] = EACH[every];
  const parts = [
    interval === 1 ? t(one) : t('Every {amount}', { amount: amountOf(system, interval, unit) }),
  ];
  if (days)
    parts.push(
      days
        .map(({ day, nth }) => {
          const name = say(SUNDAY + day * DAY, { weekday: 'long' }, system);
          if (nth === undefined) return name;
          if (nth === -1) return t('{day} (the last)', { day: name });
          return nth < 0
            ? t('{day} (no. {number} from the end)', { day: name, number: -nth })
            : t('{day} (no. {number})', { day: name, number: nth });
        })
        .join(', '),
    );
  if (monthDays)
    parts.push(
      t('Days of the month: {days}', {
        days: monthDays.map((day) => (day === -1 ? t('the last') : day)).join(', '),
      }),
    );
  if (count !== undefined) parts.push(t('Times: {count}', { count }));
  if (until !== undefined)
    parts.push(t('Until {date}', { date: say(lastOf(until), { dateStyle: 'medium' }, system) }));
  return parts.join(' · ');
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

export function alarmWords(before: number, system: TimeLocale = TIME_LOCALE): string {
  const t = (key: Message, values?: Readonly<Record<string, string | number>>): string =>
    tell(system.preferredLanguages, key, values);
  if (before === 0) return t('At time of event');
  const all = Math.abs(before);
  const [count, unit]: readonly [number, Unit] =
    all % 10_080 === 0
      ? [all / 10_080, 'week']
      : all % 1440 === 0
        ? [all / 1440, 'day']
        : all % 60 === 0
          ? [all / 60, 'hour']
          : [all, 'minute'];
  const amount = amountOf(system, count, unit);
  return before > 0 ? t('{amount} before', { amount }) : t('{amount} after', { amount });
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
