/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Frequency, Rule } from '../../calendar/time/rule.js';
import { whenIn } from '../../calendar/time/when.js';
import { dayOf, readWall, weekdayOf, writeDay, writeWall } from '../../calendar/time/zone.js';

/** What a line says of a reminder beside its name. */
export interface Written {
  readonly title: string;
  readonly due: string | null;
  readonly rule: Rule | null;
  readonly tags: readonly string[];
}

const TAG = /(?<=^|\s)#([\p{L}\p{N}_-]+)/gu;
const alone = (source: string): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, 'iu');

const EVERY = '(?:every|each|кажд\\p{L}+|кожн\\p{L}+)';
const UNITS: readonly (readonly [Frequency, RegExp])[] = [
  ['daily', alone(`${EVERY}\\s+(?:day|день|дня)|daily|ежедневно|щодня`)],
  ['weekly', alone(`${EVERY}\\s+(?:week|неделю|тиждень|тижня)|weekly|еженедельно|щотижня`)],
  ['monthly', alone(`${EVERY}\\s+(?:month|месяц|місяць|місяця)|monthly|ежемесячно|щомісяця`)],
  ['yearly', alone(`${EVERY}\\s+(?:year|год|рік|року)|yearly|ежегодно|щороку`)],
];
const WORKDAYS = alone('every\\s+weekday|weekdays|по\\s+будням|у\\s+будні|по\\s+буднях');
const EVERY_ONE = alone(`${EVERY}\\s+(\\p{L}{3,12})`);

function ruleIn(text: string): { readonly rule: Rule; readonly rest: string } | null {
  const cut = (found: RegExpExecArray): string =>
    `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`;
  const work = WORKDAYS.exec(text);
  if (work)
    return {
      rule: {
        every: 'weekly',
        interval: 1,
        weekStart: 1,
        days: [1, 2, 3, 4, 5].map((day) => ({ day })),
      },
      rest: cut(work),
    };
  for (const [every, pattern] of UNITS) {
    const found = pattern.exec(text);
    if (found) return { rule: { every, interval: 1, weekStart: 1 }, rest: cut(found) };
  }
  // "Every Monday": the day itself stays in the text, and is the first time.
  const one = EVERY_ONE.exec(text);
  const day = one?.[1] === undefined ? null : whenIn(one[1], 0);
  if (!one || !day?.allDay || day.rest !== '') return null;
  return { rule: { every: 'weekly', interval: 1, weekStart: 1 }, rest: `${cut(one)} ${one[1]}` };
}

/** Reads "Buy milk tomorrow at 6pm #home". `now` is the time on the wall. */
export function readLine(text: string, now: number): Written {
  const tags = [...new Set([...text.matchAll(TAG)].flatMap(([, tag]) => (tag ? [tag] : [])))];
  const bare = text.replaceAll(TAG, ' ');
  const again = ruleIn(bare);
  const when = whenIn(again?.rest ?? bare, now);
  const title = (when?.rest ?? again?.rest ?? bare).replaceAll(/\s+/g, ' ').trim();
  // A line that is only a time has a name all the same.
  const whole = title === '' ? text.replaceAll(/\s+/g, ' ').trim() : title;
  const first = when?.start ?? (again ? firstDay(again.rule, now) : null);
  const due = first === null ? null : when && !when.allDay ? writeWall(first) : writeDay(first);
  return { title: whole, due, rule: again?.rule ?? null, tags };
}

/** Today, or the first day after it that the rule names. */
function firstDay({ days }: Rule, now: number): number {
  const today = dayOf(now);
  if (!days) return today;
  for (let ahead = 0; ahead < 7; ahead += 1) {
    const wall = today + ahead * 86_400_000;
    if (days.some(({ day }) => day === weekdayOf(wall))) return wall;
  }
  return today;
}

export const isDue = (text: string): boolean => readWall(text) !== null;
