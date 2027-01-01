/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const folders = sqliteTable('folders', {
  id: text().primaryKey(),
  name: text().notNull(),
  rule: text(),
  place: integer().notNull(),
});

export const notes = sqliteTable('notes', {
  /** The index of the letters counts by it, so it has to stay the same. */
  number: integer().primaryKey(),
  id: text().notNull().unique(),
  folder: text().notNull(),
  created: integer().notNull(),
  edited: integer().notNull(),
  pinned: integer({ mode: 'boolean' }).notNull(),
  deleted: integer(),
  title: text().notNull(),
  body: text('body_json').notNull(),
  /** Both are none where the note is locked. */
  markdown: text(),
  plain: text(),
  /** JSON of the salt, the vector and the text. */
  sealed: text(),
  /** JSON of `{ key, edited, tag?, folderId? }` when mirrored from an external service. */
  source: text(),
});

export const files = sqliteTable('files', {
  id: text().primaryKey(),
  name: text().notNull(),
  mime: text().notNull(),
  size: integer().notNull(),
  /** How the bytes are called in the folder beside. */
  sha256: text().notNull(),
});

export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, rule TEXT, place INTEGER NOT NULL) STRICT;
  CREATE TABLE notes (
    number INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    folder TEXT NOT NULL,
    created INTEGER NOT NULL,
    edited INTEGER NOT NULL,
    pinned INTEGER NOT NULL,
    deleted INTEGER,
    title TEXT NOT NULL,
    body_json TEXT NOT NULL,
    markdown TEXT,
    plain TEXT,
    sealed TEXT,
    CHECK (sealed IS NULL OR (markdown IS NULL AND plain IS NULL))
  ) STRICT;
  CREATE TABLE files (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL
  ) STRICT;
  CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

  CREATE VIRTUAL TABLE letters USING fts5(
    title, plain, content='notes', content_rowid='number', prefix='2 3',
    tokenize="unicode61 remove_diacritics 2"
  );
  -- Words leave the index at once: those of a note that is locked now must be nowhere.
  INSERT INTO letters(letters, rank) VALUES ('secure-delete', 1);
  CREATE TRIGGER notes_added AFTER INSERT ON notes BEGIN
    INSERT INTO letters(rowid, title, plain) VALUES (new.number, new.title, new.plain);
  END;
  CREATE TRIGGER notes_gone AFTER DELETE ON notes BEGIN
    INSERT INTO letters(letters, rowid, title, plain)
      VALUES ('delete', old.number, old.title, old.plain);
  END;
  CREATE TRIGGER notes_changed AFTER UPDATE OF title, plain ON notes BEGIN
    INSERT INTO letters(letters, rowid, title, plain)
      VALUES ('delete', old.number, old.title, old.plain);
    INSERT INTO letters(rowid, title, plain) VALUES (new.number, new.title, new.plain);
  END;
  `,
  `ALTER TABLE notes ADD COLUMN source TEXT;`,
];
