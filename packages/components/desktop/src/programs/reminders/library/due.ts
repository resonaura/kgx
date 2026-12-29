/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { repeated } from '../../calendar/time/repeat.js';
import type { Rule } from '../../calendar/time/rule.js';
import {
  DAY,
  dayOf,
  MINUTE,
  momentOf,
  readWall,
  writeDay,
  writeWall,
} from '../../calendar/time/zone.js';
import type { Reminder } from './types.js';

export const isDay = (due: string): boolean => due.length === 10;
export const wallOf = ({ due }: Pick<Reminder, 'due'>): number | null =>
  due === null ? null : readWall(due);
export const writeDue = (wall: number, day: boolean): string =>
  day ? writeDay(wall) : writeWall(wall);

/** Whether the time is over; a day is over when the next one begins. */
export function isOverdue({ due, done }: Reminder, now: number): boolean {
  const wall = due === null ? null : readWall(due);
  if (wall === null || due === null || done !== null) return false;
  return (isDay(due) ? wall + DAY : wall) <= now;
}

/** The next time of one that comes again: the first that is still ahead. Null after the last. */
export function nextDue(
  { due, rule }: Reminder,
  now: number,
): { readonly due: string; readonly rule: Rule } | null {
  const start = due === null ? null : readWall(due);
  if (start === null || due === null || !rule) return null;
  const from = Math.max(start + 1, isDay(due) ? dayOf(now) : now);
  let passed = 0;
  for (const wall of repeated(start, rule, rule.count === undefined ? from : start)) {
    if (wall >= from) {
      const { count, ...open } = rule;
      return {
        due: writeDue(wall, isDay(due)),
        rule: count === undefined ? open : { ...open, count: count - passed },
      };
    }
    passed += 1;
  }
  return null;
}

/** One time at which the person is told of a reminder. */
export interface DueRing {
  readonly reminder: Reminder;
  readonly rings: number;
  readonly early: boolean;
}

/** What rings after `from` and until `to`, in moments. */
export function ringsBetween(
  reminders: readonly Reminder[],
  from: number,
  to: number,
  zone: string,
  dayAt: number,
): readonly DueRing[] {
  return reminders.flatMap((reminder): readonly DueRing[] => {
    const wall = wallOf(reminder);
    if (wall === null || reminder.due === null || reminder.done !== null) return [];
    const at = isDay(reminder.due) ? wall + dayAt * MINUTE : wall;
    const main = momentOf(at, zone);
    const all = [{ reminder, rings: main, early: false }];
    if (reminder.early !== null)
      all.unshift({ reminder, rings: momentOf(at - reminder.early * MINUTE, zone), early: true });
    return all.filter(({ rings }) => rings > from && rings <= to);
  });
}
