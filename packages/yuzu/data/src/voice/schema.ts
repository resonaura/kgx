/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const folders = sqliteTable('folders', {
  id: text().primaryKey(),
  name: text().notNull(),
  place: integer().notNull(),
});

/** The sound itself is a file beside the database, by the id of its recording. */
export const recordings = sqliteTable('recordings', {
  id: text().primaryKey(),
  name: text().notNull(),
  made: integer().notNull(),
  seconds: real().notNull(),
  /** The whole recording as JSON, with its words. */
  body: text('body_json').notNull(),
});

export const MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE folders (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, place INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE recordings (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    made INTEGER NOT NULL,
    seconds REAL NOT NULL,
    body_json TEXT NOT NULL
  ) STRICT;
  CREATE INDEX recordings_made ON recordings (made DESC);
  CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  `,
];
