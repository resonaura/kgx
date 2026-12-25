/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  plainEvent,
  readCalendar,
  readEvent,
  type CalendarChange,
  type CalendarEvent,
  type CalendarLibrary,
} from '@kgx/desktop/data';
import { asc, inArray } from 'drizzle-orm';
import { openDatabase } from '../sqlite/database.js';
import { finder, parsed, putPreferences, readPreferences } from '../sqlite/shared.js';
import { events, lists, MIGRATIONS } from './schema.js';

export interface CalendarDataOptions {
  readonly file: string;
  readonly readOnly?: boolean;
}

export interface CalendarData {
  readonly readOnly?: string;
  readonly load: () => CalendarLibrary | null;
  readonly save: (change: CalendarChange) => void;
  /** The best first, from all lists. When an event is, its own rule says. */
  readonly search: (query: string, most?: number) => readonly CalendarEvent[];
  readonly close: () => void;
}

/** The events of a person in SQLite. It waits for the disk, so a process with a window runs it aside. */
export function openCalendarData({ file, readOnly = false }: CalendarDataOptions): CalendarData {
  const database = openDatabase({ file, migrations: MIGRATIONS, readOnly });
  const { query, raw } = database;

  const load = (): CalendarLibrary | null => {
    const kept = query.select().from(lists).orderBy(asc(lists.place)).all();
    if (kept.length === 0) return null;
    const bodies = query.select({ body: events.body }).from(events).orderBy(asc(events.number));
    // The reader of the program checks all of it, as it does with any text from outside.
    return readCalendar({
      lists: kept,
      events: bodies.all().map(({ body }) => parsed(body)),
      preferences: readPreferences(database),
    });
  };

  const putEvent = (event: CalendarEvent): void => {
    const plain = plainEvent(event);
    const texts = event.changed.flatMap(({ title, place, text }) => [title, place, text]);
    const row = {
      list: event.calendar,
      start: event.start,
      finish: event.end,
      zone: event.zone,
      rule: typeof plain.rule === 'string' ? plain.rule : null,
      body: JSON.stringify(plain),
      title: event.title,
      words: [...new Set([event.place, event.text, ...texts])].filter(Boolean).join('\n'),
    };
    query
      .insert(events)
      .values({ id: event.id, ...row })
      .onConflictDoUpdate({ target: events.id, set: row })
      .run();
  };

  const found = finder(
    raw,
    `
    SELECT events.body_json AS body FROM letters JOIN events ON events.number = letters.rowid
    WHERE letters MATCH ? ORDER BY bm25(letters, 8.0, 1.0), events.start DESC LIMIT ?`,
  );
  return {
    ...(database.readOnly === undefined ? {} : { readOnly: database.readOnly }),
    load,
    save: (change) =>
      database.together(() => {
        if (change.lists) {
          query.delete(lists).run();
          for (const [place, { id, name, color, hidden }] of change.lists.entries())
            query.insert(lists).values({ id, name, color, hidden, place }).run();
        }
        for (const event of change.events ?? []) putEvent(event);
        if (change.goneEvents)
          query
            .delete(events)
            .where(inArray(events.id, [...change.goneEvents]))
            .run();
        putPreferences(database, change.preferences);
      }),
    search: (text, most = 20) =>
      found(text, most).flatMap(({ body }) => {
        const event = readEvent(parsed(String(body)));
        return event ? [event] : [];
      }),
    close: database.close,
  };
}
