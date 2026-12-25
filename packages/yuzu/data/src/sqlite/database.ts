/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { drizzle, type NodeSQLiteDatabase } from 'drizzle-orm/node-sqlite';

export interface DatabaseOptions {
  readonly file: string;
  /** Each brings a database from the version of its place in the list to the next one. */
  readonly migrations: readonly string[];
  /** For programs that only look. */
  readonly readOnly?: boolean;
}

export interface Database {
  readonly query: NodeSQLiteDatabase;
  readonly raw: DatabaseSync;
  /** Why nothing can be written. */
  readonly readOnly?: string;
  /** Does all of the work or nothing of it. */
  readonly together: <Value>(work: () => Value) => Value;
  readonly close: () => void;
}

/** Another process may write at this moment; it is done in a moment. */
const BUSY_MS = 5000;

const versionOf = (raw: DatabaseSync): number =>
  Number(raw.prepare('PRAGMA user_version').get()?.user_version ?? 0);

/** Opens a database, and brings an old one to the newest version after a copy was made of it. */
export function openDatabase({ file, migrations, readOnly = false }: DatabaseOptions): Database {
  if (!readOnly) mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  let raw = new DatabaseSync(file, { readOnly });
  try {
    raw.exec(`PRAGMA busy_timeout = ${BUSY_MS}`);
    const version = versionOf(raw);
    const newest = migrations.length;
    let reason: string | undefined;
    if (version > newest) {
      raw.close();
      raw = new DatabaseSync(file, { readOnly: true });
      reason = 'This was written by a newer version of the program, so it is only read here.';
    } else if (readOnly) {
      if (version < newest) throw new Error('The database has yet to be opened by its program.');
      reason = 'The database is open for reading.';
    } else {
      raw.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA foreign_keys = ON;
        -- What a person deletes or locks does not stay in the free parts of the file.
        PRAGMA secure_delete = ON;
      `);
      if (version < newest) migrate(raw, file, migrations);
    }
    const open = raw;
    return {
      query: drizzle({ client: open }),
      raw: open,
      ...(reason === undefined ? {} : { readOnly: reason }),
      together: (work) => together(open, work),
      close: () => {
        if (reason === undefined)
          open.exec('PRAGMA synchronous = FULL; PRAGMA wal_checkpoint(TRUNCATE)');
        open.close();
      },
    };
  } catch (error) {
    raw.close();
    throw error;
  }
}

function together<Value>(raw: DatabaseSync, work: () => Value): Value {
  raw.exec('BEGIN IMMEDIATE');
  try {
    const value = work();
    raw.exec('COMMIT');
    return value;
  } catch (error) {
    // Some faults, such as a full disk, have already taken it back.
    if (raw.isTransaction) raw.exec('ROLLBACK');
    throw error;
  }
}

function migrate(raw: DatabaseSync, file: string, migrations: readonly string[]): void {
  const from = versionOf(raw);
  if (from > 0) {
    const copy = `${file}.version-${from}`;
    // A copy that is there is of a migration that did not come to its end.
    if (existsSync(copy)) rmSync(copy);
    raw.prepare('VACUUM INTO ?').run(copy);
  }
  together(raw, () => {
    // Another process may have done it while this one waited.
    for (let step = versionOf(raw); step < migrations.length; step += 1) {
      raw.exec(migrations[step] ?? '');
      raw.exec(`PRAGMA user_version = ${step + 1}`);
    }
  });
}
