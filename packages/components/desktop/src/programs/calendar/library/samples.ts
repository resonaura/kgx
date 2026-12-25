/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DAY, dayOf, HOUR, ownZone, wallAt, writeDay, writeWall } from '../time/zone.js';
import { addEvent, type Draft } from './change.js';
import { EMPTY_CALENDAR, type CalendarLibrary } from './types.js';

/** What a new person finds, around the day of today. */
export function firstCalendar(now: number = Date.now(), zone: string = ownZone()): CalendarLibrary {
  const today = dayOf(wallAt(now, zone));
  const event = (title: string, start: number, end: number, more: Partial<Draft> = {}): Draft => {
    const allDay = more.allDay ?? false;
    const write = allDay ? writeDay : writeWall;
    return {
      title,
      place: '',
      text: '',
      url: '',
      start: write(today + start),
      end: write(today + end),
      allDay,
      status: 'confirmed',
      alarms: [],
      calendar: 'home',
      zone: allDay ? null : zone,
      ...more,
    };
  };
  return [
    event('Tea with Mira', 10 * HOUR, 11 * HOUR, { place: 'Tea House', alarms: [15] }),
    event('Review', 14 * HOUR, 15.5 * HOUR, {
      calendar: 'work',
      rule: { every: 'weekly', interval: 1, weekStart: 1 },
    }),
    event('Garden', DAY + 9 * HOUR, DAY + 12 * HOUR),
    event('Trip', 3 * DAY, 5 * DAY, { allDay: true }),
  ].reduce<CalendarLibrary>((library, one) => addEvent(library, one, now)[0], EMPTY_CALENDAR);
}
