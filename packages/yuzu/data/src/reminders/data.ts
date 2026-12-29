/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  plainReminder,
  readReminder,
  readReminders,
  type Reminder,
  type RemindersChange,
  type RemindersLibrary,
} from '@kgx/desktop/data';
import { asc, eq, inArray } from 'drizzle-orm';
import { openDatabase } from '../sqlite/database.js';
import { finder, parsed, putPreferences, readPreferences } from '../sqlite/shared.js';
import { lists, MIGRATIONS, reminders } from './schema.js';

export interface RemindersDataOptions {
  readonly file: string;
  readonly readOnly?: boolean;
}

export interface RemindersData {
  readonly readOnly?: string;
  readonly load: () => RemindersLibrary | null;
  readonly save: (change: RemindersChange) => void;
  /** The best first, also of those that are done. */
  readonly search: (query: string, most?: number) => readonly Reminder[];
  readonly close: () => void;
}

/** The reminders of a person in SQLite. It waits for the disk, so a window runs it aside. */
export function openRemindersData({ file, readOnly = false }: RemindersDataOptions): RemindersData {
  const database = openDatabase({ file, migrations: MIGRATIONS, readOnly });
  const { query, raw } = database;

  const load = (): RemindersLibrary | null => {
    const kept = query.select().from(lists).orderBy(asc(lists.place)).all();
    if (kept.length === 0) return null;
    const bodies = (kind: 'list' | 'group'): readonly unknown[] =>
      kept.flatMap((row) => (row.kind === kind ? [parsed(row.body)] : []));
    const all = query.select({ body: reminders.body }).from(reminders);
    // The reader of the program checks all of it, as it does with any text from outside.
    return readReminders({
      groups: bodies('group'),
      lists: bodies('list'),
      reminders: all
        .orderBy(asc(reminders.number))
        .all()
        .map(({ body }) => parsed(body)),
      preferences: readPreferences(database),
    });
  };

  const putLists = (
    kind: 'list' | 'group',
    rows: readonly { readonly id: string; readonly name: string }[],
  ): void => {
    query.delete(lists).where(eq(lists.kind, kind)).run();
    for (const [place, row] of rows.entries())
      query
        .insert(lists)
        .values({ id: row.id, kind, name: row.name, place, body: JSON.stringify(row) })
        .run();
  };
  const putReminder = (reminder: Reminder): void => {
    const row = {
      list: reminder.list,
      due: reminder.due,
      done: reminder.done,
      body: JSON.stringify(plainReminder(reminder)),
      title: reminder.title,
      words: [reminder.notes, ...reminder.tags, reminder.spot?.name].filter(Boolean).join('\n'),
    };
    query
      .insert(reminders)
      .values({ id: reminder.id, ...row })
      .onConflictDoUpdate({ target: reminders.id, set: row })
      .run();
  };

  const found = finder(
    raw,
    `
    SELECT reminders.body_json AS body FROM letters
    JOIN reminders ON reminders.number = letters.rowid
    WHERE letters MATCH ?
    ORDER BY reminders.done IS NOT NULL, bm25(letters, 8.0, 1.0), reminders.number DESC LIMIT ?`,
  );
  return {
    ...(database.readOnly === undefined ? {} : { readOnly: database.readOnly }),
    load,
    save: (change) =>
      database.together(() => {
        if (change.groups) putLists('group', change.groups);
        if (change.lists) putLists('list', change.lists);
        for (const reminder of change.reminders ?? []) putReminder(reminder);
        if (change.goneReminders)
          query
            .delete(reminders)
            .where(inArray(reminders.id, [...change.goneReminders]))
            .run();
        putPreferences(database, change.preferences);
      }),
    search: (text, most = 20) =>
      found(text, most).flatMap(({ body }) => {
        const reminder = readReminder(parsed(String(body)));
        return reminder ? [reminder] : [];
      }),
    close: database.close,
  };
}
