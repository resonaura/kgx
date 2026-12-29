/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { GuestEvent, Guests } from '../../calendar/guests.js';
import { DAY, HOUR } from '../../calendar/time/zone.js';
import type { RemindersSession } from '../session.js';
import { listOf } from './change.js';
import { isDay, wallOf } from './due.js';
import type { RemindersLibrary } from './types.js';

/** Those with a day, as the calendar shows what is not its own. */
export function guestReminders(library: RemindersLibrary): readonly GuestEvent[] {
  if (!library.preferences.inCalendar) return [];
  return library.reminders.flatMap((reminder) => {
    const wall = wallOf(reminder);
    if (wall === null || reminder.due === null || reminder.done !== null) return [];
    const allDay = isDay(reminder.due);
    return [
      {
        id: reminder.id,
        title: reminder.title,
        start: wall,
        end: wall + (allDay ? DAY : HOUR / 2),
        allDay,
        color: listOf(library, reminder.list)?.color ?? 'hueBlue',
      },
    ];
  });
}

/** The same, from a session in the same process. */
export const calendarReminders = (session: RemindersSession, show: () => void): Guests => ({
  subscribe: session.store.subscribe,
  events: () => guestReminders(session.library),
  open: (id) => {
    session.show(id);
    show();
  },
  move: (id, start, allDay) => session.moveTo(id, start, allDay),
});
