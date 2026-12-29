/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  readAccounts,
  readBody,
  readMail,
  type MailBody,
  type MailChange,
  type MailLibrary,
} from '@kgx/desktop/data';
import { desc, eq, inArray } from 'drizzle-orm';
import { openDatabase } from '../sqlite/database.js';
import { finder, parsed } from '../sqlite/shared.js';
import { bodies, messages, MIGRATIONS, parts } from './schema.js';

export interface MailDataOptions {
  readonly file: string;
  readonly readOnly?: boolean;
}
export interface MailData {
  readonly readOnly?: string;
  readonly load: () => MailLibrary | null;
  readonly save: (change: MailChange) => void;
  /** Only the accounts, for a program that shows them. */
  readonly accounts: () => MailLibrary['accounts'];
  /** The text of one message. */
  readonly body: (id: string) => MailBody | null;
  readonly write: (id: string, body: MailBody) => void;
  readonly forget: (ids: readonly string[]) => void;
  /** The messages that have all of these words in their text. */
  readonly search: (words: string, most?: number) => readonly string[];
  readonly close: () => void;
}

/** So many can be named in one question. */
const STEP = 500;

/** The mail of a person in SQLite. A window runs it aside. */
export function openMailData({ file, readOnly = false }: MailDataOptions): MailData {
  const database = openDatabase({ file, migrations: MIGRATIONS, readOnly });
  const { query, raw } = database;
  const find = finder(
    raw,
    `SELECT bodies.id AS id FROM letters JOIN bodies ON bodies.number = letters.rowid
     WHERE letters MATCH ? ORDER BY letters.rank LIMIT ?`,
  );
  return {
    ...(database.readOnly === undefined ? {} : { readOnly: database.readOnly }),
    load: () => {
      const rest = query.select().from(parts).all();
      // Nothing was ever saved here. All of the mail may have been deleted since.
      if (rest.length === 0) return null;
      const all = query.select({ body: messages.body }).from(messages);
      return readMail({
        ...Object.fromEntries(rest.map(({ key, value }) => [key, parsed(value)])),
        messages: all
          .orderBy(desc(messages.at))
          .all()
          .map(({ body }) => parsed(body)),
      });
    },
    save: (change) =>
      database.together(() => {
        for (const message of change.messages ?? []) {
          const { id, account, at } = message;
          const row = { account, at, body: JSON.stringify(message) };
          query
            .insert(messages)
            .values({ id, ...row })
            .onConflictDoUpdate({ target: messages.id, set: row })
            .run();
        }
        const gone = change.goneMessages ?? [];
        for (let at = 0; at < gone.length; at += STEP)
          query
            .delete(messages)
            .where(inArray(messages.id, gone.slice(at, at + STEP)))
            .run();
        for (const [key, one] of Object.entries(change.rest ?? {})) {
          const value = JSON.stringify(one);
          query
            .insert(parts)
            .values({ key, value })
            .onConflictDoUpdate({ target: parts.key, set: { value } })
            .run();
        }
      }),
    accounts: () => {
      const row = query.select().from(parts).where(eq(parts.key, 'accounts')).get();
      return row ? readAccounts(parsed(row.value)) : [];
    },
    body: (id) => {
      const row = query.select().from(bodies).where(eq(bodies.id, id)).get();
      return row ? readBody({ ...row, draft: parsed(row.draft) }) : null;
    },
    write: (id, { text, html, draft }) => {
      const row = { text, html, draft: draft ? JSON.stringify(draft) : null };
      query
        .insert(bodies)
        .values({ id, ...row })
        .onConflictDoUpdate({ target: bodies.id, set: row })
        .run();
    },
    forget: (ids) =>
      database.together(() => {
        for (let at = 0; at < ids.length; at += STEP)
          query
            .delete(bodies)
            .where(inArray(bodies.id, ids.slice(at, at + STEP)))
            .run();
      }),
    search: (words, most = 500) => find(words, most).map((row) => String(row.id)),
    close: database.close,
  };
}
