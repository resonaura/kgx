/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Guests } from '../../calendar/guests.js';
import { DAY, dayOf, HOUR } from '../../calendar/time/zone.js';
import type { RemindersSession } from '../session.js';
import { listOf } from './change.js';
import { isDay, wallOf, writeDue } from './due.js';

/** Those with a day, as the calendar shows what is not its own. */
export const calendarReminders = (session: RemindersSession, show: () => void): Guests => ({
  subscribe: session.store.subscribe,
  events: () => {
    const { reminders, preferences } = session.library;
    if (!preferences.inCalendar) return [];
    return reminders.flatMap((reminder) => {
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
          color: listOf(session.library, reminder.list)?.color ?? 'hueBlue',
        },
      ];
    });
  },
  open: (id) => {
    const reminder = session.library.reminders.find((one) => one.id === id);
    if (!reminder) return;
    session.go(reminder.list);
    session.set({ chosen: [id], about: id });
    show();
  },
  move: (id, start, allDay) =>
    session.change(id, { due: writeDue(allDay ? dayOf(start) : start, allDay) }),
});
