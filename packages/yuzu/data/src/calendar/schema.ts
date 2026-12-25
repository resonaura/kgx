/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const lists = sqliteTable('lists', {
  id: text().primaryKey(),
  name: text().notNull(),
  color: text().notNull(),
  hidden: integer({ mode: 'boolean' }).notNull(),
  place: integer().notNull(),
});

export const events = sqliteTable('events', {
  /** The index of the words counts by it, so it has to stay the same. */
  number: integer().primaryKey(),
  id: text().notNull().unique(),
  list: text().notNull(),
  /** Wall times in the zone; both are here for people and for other programs that look. */
  start: text().notNull(),
  finish: text().notNull(),
  zone: text(),
  /** The rule in the words of calendar files. */
  rule: text(),
  /** The whole event as JSON. */
  body: text('body_json').notNull(),
  title: text().notNull(),
  /** Places, notes and the titles of single times that are not as the others. */
  words: text().notNull(),
});

export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE lists (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, color TEXT NOT NULL, hidden INTEGER NOT NULL,
    place INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE events (
    number INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    list TEXT NOT NULL,
    start TEXT NOT NULL,
    finish TEXT NOT NULL,
    zone TEXT,
    rule TEXT,
    body_json TEXT NOT NULL,
    title TEXT NOT NULL,
    words TEXT NOT NULL
  ) STRICT;
  CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

  CREATE VIRTUAL TABLE letters USING fts5(
    title, words, content='events', content_rowid='number', prefix='2 3',
    tokenize="unicode61 remove_diacritics 2"
  );
  INSERT INTO letters(letters, rank) VALUES ('secure-delete', 1);
  CREATE TRIGGER events_added AFTER INSERT ON events BEGIN
    INSERT INTO letters(rowid, title, words) VALUES (new.number, new.title, new.words);
  END;
  CREATE TRIGGER events_gone AFTER DELETE ON events BEGIN
    INSERT INTO letters(letters, rowid, title, words)
      VALUES ('delete', old.number, old.title, old.words);
  END;
  CREATE TRIGGER events_changed AFTER UPDATE OF title, words ON events BEGIN
    INSERT INTO letters(letters, rowid, title, words)
      VALUES ('delete', old.number, old.title, old.words);
    INSERT INTO letters(rowid, title, words) VALUES (new.number, new.title, new.words);
  END;
  `,
];
