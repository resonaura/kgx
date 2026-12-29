/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const messages = sqliteTable('messages', {
  id: text().primaryKey(),
  account: text().notNull(),
  at: integer().notNull(),
  /** The whole message as JSON, without its text. */
  body: text('body_json').notNull(),
});

/** Accounts, mailboxes, rules and the rest, each whole as JSON by its name. */
export const parts = sqliteTable('parts', { key: text().primaryKey(), value: text().notNull() });

export const bodies = sqliteTable('bodies', {
  /** The index of the words counts by it, so it has to stay the same. */
  number: integer().primaryKey(),
  id: text().notNull().unique(),
  text: text().notNull(),
  html: text(),
  draft: text('draft_json'),
});

export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE messages (
    id TEXT PRIMARY KEY, account TEXT NOT NULL, at INTEGER NOT NULL, body_json TEXT NOT NULL
  ) STRICT;
  CREATE INDEX messages_at ON messages (at DESC);
  CREATE TABLE parts (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  CREATE TABLE bodies (
    number INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, text TEXT NOT NULL, html TEXT,
    draft_json TEXT
  ) STRICT;

  CREATE VIRTUAL TABLE letters USING fts5(
    text, content='bodies', content_rowid='number', prefix='2 3',
    tokenize="unicode61 remove_diacritics 2"
  );
  INSERT INTO letters(letters, rank) VALUES ('secure-delete', 1);
  CREATE TRIGGER bodies_added AFTER INSERT ON bodies BEGIN
    INSERT INTO letters(rowid, text) VALUES (new.number, new.text);
  END;
  CREATE TRIGGER bodies_gone AFTER DELETE ON bodies BEGIN
    INSERT INTO letters(letters, rowid, text) VALUES ('delete', old.number, old.text);
  END;
  CREATE TRIGGER bodies_changed AFTER UPDATE OF text ON bodies BEGIN
    INSERT INTO letters(letters, rowid, text) VALUES ('delete', old.number, old.text);
    INSERT INTO letters(rowid, text) VALUES (new.number, new.text);
  END;
  `,
];
