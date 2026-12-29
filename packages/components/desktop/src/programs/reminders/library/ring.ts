/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { say } from '../../../locale/messages.js';
import { TIME_LOCALE, type TimeLocale } from '../../../locale/state.js';
import { say as sayWall } from '../../calendar/library/words.js';
import type { Ring } from '../../calendar/library/alarms.js';
import { ownZone } from '../../calendar/time/zone.js';
import { watchClock } from '../../keep/watch.js';
import { isDay, ringsBetween, wallOf } from './due.js';
import type { Reminder, RemindersLibrary, Spot } from './types.js';

export interface ReminderRingOptions {
  readonly library: () => RemindersLibrary | Promise<RemindersLibrary>;
  /** The name of a ring is the id of its reminder. */
  readonly ring: (ring: Ring) => void;
  readonly onError?: (error: unknown) => void;
  readonly everyMs?: number;
  readonly now?: () => number;
  readonly zone?: () => string;
  readonly system?: () => TimeLocale;
}

const dueWords = (reminder: Reminder, system: TimeLocale): string => {
  const wall = wallOf(reminder);
  if (wall === null || reminder.due === null) return '';
  return isDay(reminder.due)
    ? sayWall(wall, { dateStyle: 'medium' }, system)
    : sayWall(wall, { dateStyle: 'medium', timeStyle: 'short' }, system);
};

const ringOf = (reminder: Reminder, first: string, system: TimeLocale): Ring => ({
  name: reminder.id,
  title: reminder.title || say(system.preferredLanguages, 'New Reminder'),
  body: [first, reminder.notes].filter(Boolean).join('\n'),
});

/** Tells of reminders in time. */
export const watchReminders = ({
  library,
  ring,
  zone = ownZone,
  system = () => TIME_LOCALE,
  ...clock
}: ReminderRingOptions): (() => void) =>
  watchClock({
    ...clock,
    look: async (from, to) => {
      const { reminders, preferences } = await library();
      const due = ringsBetween(reminders, from, to, zone(), preferences.dayAt);
      for (const { reminder } of due.toSorted((a, b) => a.rings - b.rings))
        ring(ringOf(reminder, dueWords(reminder, system()), system()));
    },
  });

export interface Position {
  readonly latitude: number;
  readonly longitude: number;
}

/** How near one has to come. A position of a phone or a network is not better than this. */
const NEAR_M = 150;
const EARTH_M = 6_371_000;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;
export function metresBetween(a: Position, b: Position): number {
  const [one, two] = [radians(a.latitude), radians(b.latitude)];
  const high = Math.sin((two - one) / 2) ** 2;
  const wide = Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return (
    2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(high + Math.cos(one) * Math.cos(two) * wide)))
  );
}

/** Tells of reminders with a place when the person comes there, or goes away. */
export function watchSpots({
  library,
  ring,
  system = () => TIME_LOCALE,
}: Pick<ReminderRingOptions, 'ring' | 'system'> & {
  readonly library: () => RemindersLibrary;
}): (position: Position) => void {
  const near = new Map<string, boolean>();
  const nameOf = (id: string, { latitude, longitude }: Spot): string =>
    `${id} ${latitude} ${longitude}`;
  return (position) => {
    for (const reminder of library().reminders) {
      const { id, spot, done } = reminder;
      if (!spot || done !== null) continue;
      const name = nameOf(id, spot);
      const before = near.get(name);
      const here = metresBetween(position, spot) <= NEAR_M;
      near.set(name, here);
      // Where the person was at first is not a coming or a going.
      if (before === undefined || before === here) continue;
      if (here === (spot.when === 'arriving')) ring(ringOf(reminder, spot.name, system()));
    }
  };
}
