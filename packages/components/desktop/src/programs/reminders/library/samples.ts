/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DAY, dayOf, HOUR, ownZone, wallAt } from '../../calendar/time/zone.js';
import { addReminder, finish, type ReminderFields } from './change.js';
import { writeDue } from './due.js';
import { EMPTY_REMINDERS, FIRST_LIST, NEW_LIST, type RemindersLibrary } from './types.js';

/** What a new person finds, around the day of today. */
export function firstReminders(
  now: number = Date.now(),
  zone: string = ownZone(),
): RemindersLibrary {
  const wall = wallAt(now, zone);
  const today = dayOf(wall);
  let library: RemindersLibrary = {
    ...EMPTY_REMINDERS,
    lists: [
      ...EMPTY_REMINDERS.lists,
      {
        ...NEW_LIST,
        id: 'groceries',
        name: 'Groceries',
        color: 'hueOrange',
        icon: 'shopping-cart',
        groceries: true,
      },
      {
        ...NEW_LIST,
        id: 'home',
        name: 'Home',
        color: 'hueGreen',
        icon: 'home',
        look: 'columns',
        sections: [
          { id: 'garden', name: 'Garden' },
          { id: 'kitchen', name: 'Kitchen' },
        ],
      },
    ],
  };
  const add = (list: string, title: string, more: ReminderFields = {}): string => {
    const [next, id] = addReminder(library, { ...more, list, title }, now);
    library = next;
    return id;
  };
  add(FIRST_LIST, 'Call Mira about the trip', {
    due: writeDue(today + 18 * HOUR, false),
    early: 30,
    tags: ['family'],
  });
  const talk = add(FIRST_LIST, 'Prepare the talk', {
    due: writeDue(today + 2 * DAY + 10 * HOUR, false),
    notes: 'Ten minutes, and time for questions after it.',
    priority: 3,
    flagged: true,
    tags: ['work'],
  });
  add(FIRST_LIST, 'Choose the pictures', { parent: talk });
  add(FIRST_LIST, 'Rehearse once aloud', { parent: talk });
  add(FIRST_LIST, 'Water the plants', {
    due: writeDue(today, true),
    rule: { every: 'weekly', interval: 1, weekStart: 1 },
    tags: ['home'],
  });
  for (const goods of ['Milk', 'Apples', 'Bread', 'Coffee', 'Tomatoes', 'Rice'])
    add('groceries', goods);
  add('home', 'Plant the tulips', { section: 'garden', due: writeDue(today + 5 * DAY, true) });
  add('home', 'Mend the fence', { section: 'garden', priority: 1 });
  add('home', 'Fix the tap', { section: 'kitchen', flagged: true });
  const book = add('home', 'Find the ladder');
  library = finish(library, book, now, wall);

  return library;
}
