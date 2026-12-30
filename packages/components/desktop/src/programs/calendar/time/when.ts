/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { AHEAD, AHEAD_SIGNS, monthOf, weekdayBySign, weekdayIn } from './names.js';
import { DAY, dayOf, HOUR, MINUTE, weekdayOf } from './zone.js';

// Days and times as people write them in the languages of the system. All of them are times on the
// wall where the person is.

export interface When {
  readonly start: number;
  readonly end: number;
  readonly allDay: boolean;
  /** What of the text is not about time. */
  readonly rest: string;
}

/** `\b` knows only Latin letters. */
const alone = (source: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, 'iu');

const MONTH = '(\\p{L}{3,9})\\.?';
const CLOCK = '(\\d{1,2})(?:[:.](\\d\\d))?\\s*(am|pm)?';
const PATTERNS = {
  iso: alone('(?:on\\s+)?(\\d{4})-(\\d\\d)-(\\d\\d)'),
  dayMonth: alone(
    `(?:(?:on|am|el|le|il)\\s+)?(\\d{1,2})(?:st|nd|rd|th|er|\\.)?\\s+(?:(?:of|de|di)\\s+)?${MONTH}(?:\\s+(\\d{4}))?`,
  ),
  monthDay: alone(`(?:on\\s+)?${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`),
  dotted: alone('(\\d{1,2})\\.(\\d{1,2})(?:\\.(\\d{4}))?'),
  near: alone(AHEAD),
  nearSigns: AHEAD_SIGNS,
  monthSigns: /(\d{1,2})\s*[月월]\s*(\d{1,2})\s*[日号號일]/u,
  weekdaySigns:
    /([日月火水木金土])曜日?|(?:周|週|星期|礼拜|禮拜)([一二三四五六日天])|([월화수목금토일])요일/u,
  clockSigns:
    /(午前|上午|早上|오전)?(午後|下午|晚上|오후)?\s*(\d{1,2})\s*[時时点點시](?:\s*(\d{1,2})\s*[分분]|(半|반))?에?/u,
  weekday: alone(
    "(?:(next|следующ\\p{L}+|наступн\\p{L}+)\\s+)?(?:on\\s+|в[оі]?\\s+|у\\s+|(?<!\\d\\s*)am\\s+|we?\\s+|el\\s+|le\\s+|il\\s+)?(\\p{L}[\\p{L}’'-]{1,13})",
  ),
  after: alone(
    '(?:in|через)\\s+(\\d{1,3}|an?|)\\s*(min(?:ute)?s?|мин\\p{L}*|хв\\p{L}*|hours?|h|час\\p{L}*|годин\\p{L}*|days?|дн\\p{L}*|день|weeks?|недел\\p{L}*|тиж\\p{L}*)',
  ),
  range: alone(
    `(?:at\\s+|from\\s+|в\\s+|о\\s+|с\\s+|з\\s+)?${CLOCK}\\s*(?:-|–|—|to|until|до)\\s*${CLOCK}`,
  ),
  colon: alone('(?:(?:at|в|о|o|um|a las|à|alle|às)\\s+)?(\\d{1,2})[:h](\\d\\d)\\s*(am|pm|Uhr)?'),
  half: alone('(?:at\\s+)?(\\d{1,2})\\s*(am|pm)'),
  hour: alone(
    '(?:at|в|о|o|um|a las|à|alle|às)\\s+(\\d{1,2})(?:\\s*(?:часов|часа|час|годині|ч|Uhr|h))?',
  ),
  noon: alone('(?:at\\s+)?(noon|полдень|опівдні)'),
  length: alone(
    '(?:for|на)\\s+(\\d+(?:[.,]\\d+)?|an?)\\s*(min(?:ute)?s?|m|мин\\p{L}*|хв\\p{L}*|hours?|h|час\\p{L}*|годин\\p{L}*)',
  ),
} as const;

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

/**
 * The time in a text, and what is left of it; null where there is none. `on` is the day of a time
 * that names none; without it that is the next day on which the time is still to come.
 */
export function whenIn(text: string, now: number, on?: number): When | null {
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
  const named = (value: number | null): boolean => {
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
        named(dayIn(today, year, Number(month) - 1, Number(date))),
      ) ||
      take(PATTERNS.dayMonth, ([, date, month, year]) => {
        const at = monthOf(month);
        return at >= 0 && named(dayIn(today, year, at, Number(date)));
      }) ||
      take(PATTERNS.monthDay, ([, month, date, year]) => {
        const at = monthOf(month);
        return at >= 0 && named(dayIn(today, year, at, Number(date)));
      }) ||
      take(PATTERNS.dotted, ([, date, month, year]) =>
        named(dayIn(today, year, Number(month) - 1, Number(date))),
      ) ||
      [PATTERNS.near, PATTERNS.nearSigns].some((pattern) =>
        take(pattern, ([, , second, first]) => named(today + (second ? 2 : first ? 1 : 0) * DAY)),
      ) ||
      take(PATTERNS.monthSigns, ([, month, date]) =>
        named(dayIn(today, undefined, Number(month) - 1, Number(date))),
      ) ||
      take(PATTERNS.weekdaySigns, ([, first, second, third]) => {
        const wanted = weekdayBySign(first ?? second ?? third ?? '');
        return named(today + ((wanted - weekdayOf(today) + 7) % 7) * DAY);
      }) ||
      take(PATTERNS.weekday, ([, next, name = '']) => {
        const wanted = weekdayIn(name);
        if (wanted < 0) return false;
        const ahead = (wanted - weekdayOf(today) + 7) % 7;
        return named(today + (ahead === 0 && next ? 7 : ahead) * DAY);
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
          const at = clockIn(
            hour,
            pattern === PATTERNS.colon ? second : undefined,
            /^[ap]m$/i.test(half ?? '') ? half : undefined,
          );
          if (at === null) return false;
          start = at;
          return true;
        }),
      ) ||
      take(PATTERNS.clockSigns, ([, early, late, hour = '', minute, half]) => {
        const at = clockIn(hour, minute ?? (half && '30'), late ? 'pm' : early && 'am');
        // `오후 13시` is said as well.
        start = at ?? clockIn(hour, minute, undefined);
        return start !== null;
      }) ||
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
  const first = day ?? on ?? (today + from >= now ? today : today + DAY);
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
