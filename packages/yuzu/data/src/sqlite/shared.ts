/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DatabaseSync } from 'node:sqlite';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { Database } from './database.js';

/** Every database of a program has this table, and each value in it is JSON. */
export const preferences = sqliteTable('preferences', {
  key: text().primaryKey(),
  value: text().notNull(),
});

export const parsed = (text: string | null): unknown =>
  text === null ? undefined : JSON.parse(text);

export const readPreferences = ({ query }: Database): Readonly<Record<string, unknown>> =>
  Object.fromEntries(
    query
      .select()
      .from(preferences)
      .all()
      .map(({ key, value }) => [key, parsed(value)]),
  );

export function putPreferences({ query }: Database, changed: object = {}): void {
  for (const [key, value] of Object.entries(changed)) {
    const text = JSON.stringify(value);
    query
      .insert(preferences)
      .values({ key, value: text })
      .onConflictDoUpdate({ target: preferences.key, set: { value: text } })
      .run();
  }
}

/** Every word of the person as the beginning of one: `"mil"* "gar"*`. */
export function wordsOf(query: string): string {
  const words = query.normalize('NFC').match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  return words.map((word) => `"${word}"*`).join(' ');
}

/** Asks an index of words; what has no words finds nothing. */
export function finder(raw: DatabaseSync, sql: string) {
  const asked = raw.prepare(sql);
  return (text: string, most: number) => {
    const words = wordsOf(text);
    return words === '' ? [] : asked.all(words, most);
  };
}
