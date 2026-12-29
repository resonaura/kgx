/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Lists and the groups of them, each whole as JSON, in the order that the person gave them. */
export const lists = sqliteTable('lists', {
  id: text().primaryKey(),
  kind: text({ enum: ['list', 'group'] }).notNull(),
  name: text().notNull(),
  place: integer().notNull(),
  body: text('body_json').notNull(),
});

export const reminders = sqliteTable('reminders', {
  /** The index of the words counts by it, so it has to stay the same. */
  number: integer().primaryKey(),
  id: text().notNull().unique(),
  list: text().notNull(),
  /** The time on the wall, and when it was done: for people and other programs that look. */
  due: text(),
  done: integer(),
  /** The whole reminder as JSON. */
  body: text('body_json').notNull(),
  title: text().notNull(),
  /** Notes, tags and the place. */
  words: text().notNull(),
});

export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE lists (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, place INTEGER NOT NULL,
    body_json TEXT NOT NULL
  ) STRICT;
  CREATE TABLE reminders (
    number INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    list TEXT NOT NULL,
    due TEXT,
    done INTEGER,
    body_json TEXT NOT NULL,
    title TEXT NOT NULL,
    words TEXT NOT NULL
  ) STRICT;
  CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

  CREATE VIRTUAL TABLE letters USING fts5(
    title, words, content='reminders', content_rowid='number', prefix='2 3',
    tokenize="unicode61 remove_diacritics 2"
  );
  INSERT INTO letters(letters, rank) VALUES ('secure-delete', 1);
  CREATE TRIGGER reminders_added AFTER INSERT ON reminders BEGIN
    INSERT INTO letters(rowid, title, words) VALUES (new.number, new.title, new.words);
  END;
  CREATE TRIGGER reminders_gone AFTER DELETE ON reminders BEGIN
    INSERT INTO letters(letters, rowid, title, words)
      VALUES ('delete', old.number, old.title, old.words);
  END;
  CREATE TRIGGER reminders_changed AFTER UPDATE OF title, words ON reminders BEGIN
    INSERT INTO letters(letters, rowid, title, words)
      VALUES ('delete', old.number, old.title, old.words);
    INSERT INTO letters(rowid, title, words) VALUES (new.number, new.title, new.words);
  END;
  `,
];
