/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DAY, dayOf, HOUR, MINUTE, weekdayOf } from '@kgx/desktop/data';

// Days and times as people write them, in English, Russian and Ukrainian. All of them are times on
// the wall where the person is.

export interface When {
  readonly start: number;
  readonly end: number;
  readonly allDay: boolean;
  /** What of the text is not about time. */
  readonly rest: string;
}

/** English names are whole or have three letters; the others are known by how they begin. */
const MONTHS =
  'january|february|march|april|may|june|july|august|september|october|november|december янв|фев|мар|апр|мая|июн|июл|авг|сен|окт|ноя|дек січ|лют|бер|кві|тра|чер|лип|сер|вер|жов|лис|гру'
    .split(' ')
    .map((names) => names.split('|'));
const DAYS =
  'sunday|monday|tuesday|wednesday|thursday|friday|saturday воскр|понед|вторн|сред|четв|пятн|субб неділ|понед|вівт|серед|четв|п.?ятн|субот'
    .split(' ')
    .map((names) => names.split('|'));
const SHORT_DAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'];

/** `\b` knows only Latin letters. */
const alone = (source: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, 'iu');

const MONTH = '(\\p{L}{3,9})\\.?';
const CLOCK = '(\\d{1,2})(?:[:.](\\d\\d))?\\s*(am|pm)?';
const PATTERNS = {
  iso: alone('(?:on\\s+)?(\\d{4})-(\\d\\d)-(\\d\\d)'),
  dayMonth: alone(`(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:\\s+(\\d{4}))?`),
  monthDay: alone(`(?:on\\s+)?${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`),
  dotted: alone('(\\d{1,2})\\.(\\d{1,2})(?:\\.(\\d{4}))?'),
  near: alone(
    '(today|tonight|сегодня|сьогодні)|(day after tomorrow|послезавтра|післязавтра)|(tomorrow|завтра)',
  ),
  weekday: alone(
    "(?:(next|следующ\\p{L}+|наступн\\p{L}+)\\s+)?(?:on\\s+|в[оі]?\\s+|у\\s+)?(\\p{L}[\\p{L}’']{1,10})",
  ),
  after: alone(
    '(?:in|через)\\s+(\\d{1,3}|an?|)\\s*(min(?:ute)?s?|мин\\p{L}*|хв\\p{L}*|hours?|h|час\\p{L}*|годин\\p{L}*|days?|дн\\p{L}*|день|weeks?|недел\\p{L}*|тиж\\p{L}*)',
  ),
  range: alone(
    `(?:at\\s+|from\\s+|в\\s+|о\\s+|с\\s+|з\\s+)?${CLOCK}\\s*(?:-|–|—|to|until|до)\\s*${CLOCK}`,
  ),
  colon: alone('(?:at\\s+|в\\s+|о\\s+)?(\\d{1,2}):(\\d\\d)\\s*(am|pm)?'),
  half: alone('(?:at\\s+)?(\\d{1,2})\\s*(am|pm)'),
  hour: alone('(?:at|в|о)\\s+(\\d{1,2})(?:\\s*(?:часов|часа|час|годині|ч))?'),
  noon: alone('(?:at\\s+)?(noon|полдень|опівдні)'),
  length: alone(
    '(?:for|на)\\s+(\\d+(?:[.,]\\d+)?|an?)\\s*(min(?:ute)?s?|m|мин\\p{L}*|хв\\p{L}*|hours?|h|час\\p{L}*|годин\\p{L}*)',
  ),
} as const;

const indexIn = (lists: readonly (readonly string[])[], word: string): number => {
  const sought = word.toLocaleLowerCase();
  for (const [language, names] of lists.entries()) {
    const at = names.findIndex((name) =>
      language === 0
        ? sought === name || sought === name.slice(0, 3)
        : new RegExp(`^${name}`, 'u').test(sought),
    );
    if (at >= 0) return at;
  }
  return -1;
};
const monthOf = (word = ''): number => indexIn(MONTHS, word);
function weekdayIn(word: string): number {
  const short = SHORT_DAYS.indexOf(word.toLocaleLowerCase());
  if (short >= 0) return short % 7;
  return indexIn(DAYS, word);
}

/** A day without a year is the next one there is. */
function dayIn(today: number, year: string | undefined, month: number, day: number): number | null {
  const first = year === undefined ? new Date(today).getUTCFullYear() : Number(year);
  for (const one of year === undefined ? [first, first + 1] : [first]) {
    const wall = Date.UTC(one, month, day);
    const real = new Date(wall).getUTCMonth() === month && new Date(wall).getUTCDate() === day;
    if (real && (year !== undefined || wall >= today)) return wall;
  }
  return null;
}

function clockIn(
  hour: string,
  minute: string | undefined,
  half: string | undefined,
): number | null {
  let hours = Number(hour);
  const minutes = Number(minute ?? 0);
  if (half) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (half.toLowerCase() === 'pm' ? 12 : 0);
  }
  return hours < 24 && minutes < 60 ? hours * HOUR + minutes * MINUTE : null;
}

function stepOf(count: string | undefined, unit: string): number {
  const many = !count || /^an?$/i.test(count) ? 1 : Number(count.replace(',', '.'));
  const word = unit.toLocaleLowerCase();
  const size = /^(m|мин|хв)/u.test(word)
    ? MINUTE
    : /^(h|час|год)/u.test(word)
      ? HOUR
      : /^(w|нед|тиж)/u.test(word)
        ? 7 * DAY
        : DAY;
  return many * size;
}

/** The time in a text, and what is left of it; null where there is none. */
export function whenIn(text: string, now: number): When | null {
  const today = dayOf(now);
  let rest = text;
  let day: number | null = null;
  let start: number | null = null;
  let end: number | null = null;
  let length: number | null = null;
  /** Takes the first place that `read` can make something of. */
  const take = (
    pattern: RegExp,
    read: (found: readonly (string | undefined)[]) => boolean,
  ): boolean => {
    for (const found of rest.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))) {
      if (!read(found)) continue;
      rest = `${rest.slice(0, found.index)} ${rest.slice(found.index + found[0].length)}`;
      return true;
    }
    return false;
  };
  const on = (value: number | null): boolean => {
    if (value === null) return false;
    day = value;
    return true;
  };

  take(PATTERNS.length, ([, count, unit = '']) => {
    length = stepOf(count, unit);
    return true;
  });
  const after = take(PATTERNS.after, ([, count, unit = '']) => {
    const step = stepOf(count, unit);
    const wall = now + step;
    day = dayOf(wall);
    if (step < DAY) start = Math.floor((wall - day) / MINUTE) * MINUTE;
    return true;
  });
  if (!after) {
    void (
      take(PATTERNS.iso, ([, year, month, date]) =>
        on(dayIn(today, year, Number(month) - 1, Number(date))),
      ) ||
      take(PATTERNS.dayMonth, ([, date, month, year]) => {
        const at = monthOf(month);
        return at >= 0 && on(dayIn(today, year, at, Number(date)));
      }) ||
      take(PATTERNS.monthDay, ([, month, date, year]) => {
        const at = monthOf(month);
        return at >= 0 && on(dayIn(today, year, at, Number(date)));
      }) ||
      take(PATTERNS.dotted, ([, date, month, year]) =>
        on(dayIn(today, year, Number(month) - 1, Number(date))),
      ) ||
      take(PATTERNS.near, ([, , second, first]) =>
        on(today + (second ? 2 : first ? 1 : 0) * DAY),
      ) ||
      take(PATTERNS.weekday, ([, next, name = '']) => {
        const wanted = weekdayIn(name);
        if (wanted < 0) return false;
        const ahead = (wanted - weekdayOf(today) + 7) % 7;
        return on(today + (ahead === 0 && next ? 7 : ahead) * DAY);
      })
    );
    void (
      take(PATTERNS.range, ([, hour = '', minute, half, last = '', lastMinute, lastHalf]) => {
        // `3-5` alone is not a time.
        if (!minute && !half && !lastMinute && !lastHalf) return false;
        const [from, to] = [
          clockIn(hour, minute, half ?? lastHalf),
          clockIn(last, lastMinute, lastHalf),
        ];
        if (from === null || to === null) return false;
        start = from;
        end = to > from ? to : to + DAY;
        return true;
      }) ||
      [PATTERNS.colon, PATTERNS.half, PATTERNS.hour].some((pattern) =>
        take(pattern, (found) => {
          const [, hour = '', second, third] = found;
          const half = pattern === PATTERNS.half ? second : third;
          const at = clockIn(hour, pattern === PATTERNS.colon ? second : undefined, half);
          if (at === null) return false;
          start = at;
          return true;
        }),
      ) ||
      take(PATTERNS.noon, () => {
        start = 12 * HOUR;
        return true;
      })
    );
  }
  if (day === null && start === null) return null;
  const left = rest.replaceAll(/\s+/g, ' ').replaceAll(/^[\s,;–-]+|[\s,;–-]+$/g, '');
  if (start === null) {
    const first = day ?? today;
    return { start: first, end: first + DAY, allDay: true, rest: left };
  }
  const from: number = start;
  // A time that is over today is one of tomorrow.
  const first = day ?? (today + from >= now ? today : today + DAY);
  const until: number = end ?? from + (length ?? HOUR);
  return { start: first + from, end: first + until, allDay: false, rest: left };
}

const PIECE =
  /(\d+(?:[.,]\d+)?)\s*(h|hr|hours?|ч|час\p{L}*|год\p{L}*|m|min|minutes?|мин\p{L}*|хв\p{L}*|м|s|sec|seconds?|с|сек\p{L}*)(?![\p{L}])/giu;

/** How long `10m`, `1h 30m` or `5` is, which are minutes; null for anything else. */
export function lengthIn(text: string): { readonly ms: number; readonly rest: string } | null {
  let ms = 0;
  let rest = text.replace(PIECE, (_, count: string, unit: string) => {
    const size = /^(h|ч|год)/iu.test(unit) ? HOUR : /^(m|м|хв)/iu.test(unit) ? MINUTE : 1000;
    ms += Number(count.replace(',', '.')) * size;
    return ' ';
  });
  if (ms === 0) {
    const bare = /^\s*(\d{1,3})(?=\s|$)/.exec(rest);
    if (!bare) return null;
    ms = Number(bare[1]) * MINUTE;
    rest = rest.slice(bare[0].length);
  }
  return ms > 0 && ms <= DAY ? { ms, rest: rest.replaceAll(/\s+/g, ' ').trim() } : null;
}
