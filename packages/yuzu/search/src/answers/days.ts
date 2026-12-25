/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DAY, dayOf } from '@kgx/desktop/data';
import { whenIn } from './when.js';

export interface DaysAnswer {
  /** A day on the wall, or how many days there are. */
  readonly day?: number;
  readonly count?: number;
  readonly from: string;
}

const UNTIL =
  /^(?:how many )?(?:days (?:until|till|to|since)|дней (?:до|с)|днів (?:до|з))\s+(.+)$/iu;
const STEP =
  /^(?:in\s+|через\s+)?([+-]?)\s*(\d{1,5})\s*(days?|дн\p{L}*|день|weeks?|недел\p{L}*|тиж\p{L}*|months?|месяц\p{L}*|місяц\p{L}*|years?|лет|год\p{L}*|рок\p{L}*)(?:\s+(from now|ago|назад|тому))?$/iu;

/** The same day of another month, or its last one where there is none. */
function monthsOn(day: number, count: number): number {
  const date = new Date(day);
  const first = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1);
  const next = new Date(first);
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  return first + (Math.min(date.getUTCDate(), last) - 1) * DAY;
}

/** `days until Feb 28`, `+14 days`, `3 weeks ago`. */
export function daysOf(text: string, now: number): DaysAnswer | null {
  const today = dayOf(now);
  const until = UNTIL.exec(text.trim());
  if (until) {
    const when = whenIn(until[1] ?? '', now);
    if (!when || when.rest !== '') return null;
    return { count: Math.abs(dayOf(when.start) - today) / DAY, day: dayOf(when.start), from: text };
  }
  const step = STEP.exec(text.trim());
  // `14 days` alone may be the beginning of anything.
  if (!step || !(step[1] || step[4] || /^(in|через)/iu.test(text.trim()))) return null;
  const back = step[1] === '-' || /ago|назад|тому/iu.test(step[4] ?? '');
  const count = Number(step[2]) * (back ? -1 : 1);
  const unit = (step[3] ?? '').toLocaleLowerCase();
  const day = /^(m|мес|міс)/u.test(unit)
    ? monthsOn(today, count)
    : /^(y|лет|год|рок)/u.test(unit)
      ? monthsOn(today, count * 12)
      : today + count * (/^(w|нед|тиж)/u.test(unit) ? 7 : 1) * DAY;
  // The years of a date have four digits.
  return Math.abs(new Date(day).getUTCFullYear() - 5000) < 5000 ? { day, from: text } : null;
}
