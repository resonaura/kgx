/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  effectiveAuthValue,
  isTccService,
  type SetPermissionInput,
  type TccAuthReason,
  type TccAuthValue,
  type TccClientType,
  type TccEntry,
  type TccService,
} from '@kgx/desktop';
import { openDatabase, type Database } from '@kgx/yuzu-data';

const TCC_MIGRATIONS: readonly string[] = [
  `
  CREATE TABLE IF NOT EXISTS access (
    service          TEXT NOT NULL,
    client           TEXT NOT NULL,
    client_type      TEXT NOT NULL CHECK (client_type IN ('bundle_id', 'flatpak_id', 'executable_path', 'wine_prefix')),
    auth_value       TEXT NOT NULL CHECK (auth_value IN ('unknown', 'denied', 'allowed', 'limited')),
    auth_reason      TEXT NOT NULL CHECK (auth_reason IN ('user_consent', 'user_set', 'system_set')),
    indirect_object  TEXT NOT NULL DEFAULT '',
    last_modified_at INTEGER NOT NULL,
    expires_at       INTEGER,
    app_name         TEXT,
    PRIMARY KEY (service, client, indirect_object)
  );
  CREATE INDEX IF NOT EXISTS idx_access_service ON access (service);
  CREATE INDEX IF NOT EXISTS idx_access_client ON access (client);
  CREATE TABLE IF NOT EXISTS prefs (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
];

export const SYSTEM_TCC_DB_PATH = '/etc/yuzu/tcc/tcc.db';

export function defaultUserTccDbPath(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const dataHome = env.XDG_DATA_HOME || join(env.HOME || homedir(), '.local', 'share');
  return join(dataHome, 'yuzu-tccd', 'tcc.db');
}

interface RawAccessRow {
  readonly service: string;
  readonly client: string;
  readonly client_type: string;
  readonly auth_value: string;
  readonly auth_reason: string;
  readonly indirect_object: string;
  readonly last_modified_at: number;
  readonly expires_at: number | null;
  readonly app_name: string | null;
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isTime = (value: unknown): value is number => typeof value === 'number';

/** SQLite holds any kind of value in any column, and the file is not only ours to write. */
const isAccessRow = (row: object): row is RawAccessRow =>
  'service' in row &&
  isText(row.service) &&
  'client' in row &&
  isText(row.client) &&
  'client_type' in row &&
  isText(row.client_type) &&
  'auth_value' in row &&
  isText(row.auth_value) &&
  'auth_reason' in row &&
  isText(row.auth_reason) &&
  'indirect_object' in row &&
  isText(row.indirect_object) &&
  'last_modified_at' in row &&
  isTime(row.last_modified_at) &&
  'expires_at' in row &&
  (row.expires_at === null || isTime(row.expires_at)) &&
  'app_name' in row &&
  (row.app_name === null || isText(row.app_name));

function rowToEntry(row: object): TccEntry | null {
  if (!isAccessRow(row)) return null;
  if (!isTccService(row.service)) return null;
  const clientType: TccClientType =
    row.client_type === 'flatpak_id' ||
    row.client_type === 'executable_path' ||
    row.client_type === 'wine_prefix'
      ? row.client_type
      : 'bundle_id';
  const authValue: TccAuthValue =
    row.auth_value === 'denied' || row.auth_value === 'allowed' || row.auth_value === 'limited'
      ? row.auth_value
      : 'unknown';
  const authReason: TccAuthReason =
    row.auth_reason === 'user_set' || row.auth_reason === 'system_set'
      ? row.auth_reason
      : 'user_consent';
  return {
    service: row.service,
    client: row.client,
    clientType,
    authValue,
    authReason,
    indirectObject: row.indirect_object ?? '',
    lastModifiedAt: Number(row.last_modified_at) || 0,
    expiresAt:
      row.expires_at === null || row.expires_at === undefined ? null : Number(row.expires_at),
    ...(row.app_name ? { appName: row.app_name } : {}),
  };
}

function entryKey(entry: Pick<TccEntry, 'service' | 'client' | 'indirectObject'>): string {
  return `${entry.service}\0${entry.client}\0${entry.indirectObject}`;
}

export interface TccDatabaseOptions {
  /** User-level SQLite path (`~/.local/share/yuzu/tcc/tcc.db`). */
  readonly userDbPath?: string;
  /** Optional system-level override SQLite path (`/etc/yuzu/tcc/tcc.db`). */
  readonly systemDbPath?: string;
}

export interface TccDatabase {
  readonly userDbPath: string;
  readonly systemDbPath: string;
  readonly list: (service?: TccService) => readonly TccEntry[];
  readonly get: (
    service: TccService,
    client: string,
    indirectObject?: string,
  ) => TccEntry | undefined;
  readonly check: (
    service: TccService,
    client: string,
    indirectObject?: string,
    now?: number,
  ) => TccAuthValue;
  readonly upsert: (input: SetPermissionInput) => TccEntry;
  readonly remove: (service: TccService, client: string, indirectObject?: string) => boolean;
  readonly reset: (service: TccService | 'all', client?: string) => readonly TccEntry[];
  readonly getBooleanPref: (key: string, fallback: boolean) => boolean;
  readonly setBooleanPref: (key: string, value: boolean) => void;
  readonly close: () => void;
}

function queryRows(db: Database, service?: TccService): readonly TccEntry[] {
  const stmt = service
    ? db.raw.prepare(
        `SELECT service, client, client_type, auth_value, auth_reason, indirect_object,
                last_modified_at, expires_at, app_name
           FROM access WHERE service = ? ORDER BY service, client, indirect_object`,
      )
    : db.raw.prepare(
        `SELECT service, client, client_type, auth_value, auth_reason, indirect_object,
                last_modified_at, expires_at, app_name
           FROM access ORDER BY service, client, indirect_object`,
      );
  const rows = service ? stmt.all(service) : stmt.all();
  return rows.flatMap((row) => {
    const entry = rowToEntry(row);
    return entry ? [entry] : [];
  });
}

/**
 * Opens the YuzuOS TCC SQLite store (`~/.local/share/yuzu/tcc/tcc.db`) layered with
 * optional read-only system overrides from `/etc/yuzu/tcc/tcc.db`.
 */
export function openTccDatabase(options: TccDatabaseOptions = {}): TccDatabase {
  const userDbPath = options.userDbPath ?? defaultUserTccDbPath();
  const systemDbPath = options.systemDbPath ?? SYSTEM_TCC_DB_PATH;
  const userDb = openDatabase({ file: userDbPath, migrations: TCC_MIGRATIONS });
  let systemDb: Database | null = null;
  if (systemDbPath && existsSync(systemDbPath)) {
    try {
      systemDb = openDatabase({
        file: systemDbPath,
        migrations: TCC_MIGRATIONS,
        readOnly: true,
      });
    } catch {
      systemDb = null;
    }
  }

  const list = (service?: TccService): readonly TccEntry[] => {
    const merged = new Map<string, TccEntry>();
    if (systemDb) {
      for (const sysEntry of queryRows(systemDb, service)) {
        merged.set(entryKey(sysEntry), sysEntry);
      }
    }
    for (const userEntry of queryRows(userDb, service)) {
      const key = entryKey(userEntry);
      const sysOverride = merged.get(key);
      // System policies explicitly marked `system_set` override user entries;
      // otherwise user entries override system defaults.
      if (sysOverride && sysOverride.authReason === 'system_set') continue;
      merged.set(key, userEntry);
    }
    return [...merged.values()];
  };

  const get = (service: TccService, client: string, indirectObject = ''): TccEntry | undefined => {
    const key = `${service}\0${client}\0${indirectObject}`;
    return list(service).find((e) => entryKey(e) === key);
  };

  const check = (
    service: TccService,
    client: string,
    indirectObject = '',
    now = Date.now(),
  ): TccAuthValue => effectiveAuthValue(get(service, client, indirectObject), now);

  const upsert = (input: SetPermissionInput): TccEntry => {
    const indirect = input.indirectObject ?? '';
    const existing = get(input.service, input.client, indirect);
    const entry: TccEntry = {
      service: input.service,
      client: input.client,
      clientType: input.clientType ?? existing?.clientType ?? 'bundle_id',
      authValue: input.authValue,
      authReason: input.authReason ?? 'user_set',
      indirectObject: indirect,
      lastModifiedAt: Date.now(),
      expiresAt: input.expiresAt !== undefined ? input.expiresAt : (existing?.expiresAt ?? null),
      ...((input.appName ?? existing?.appName)
        ? { appName: input.appName ?? existing?.appName }
        : {}),
    };
    userDb.together(() => {
      userDb.raw
        .prepare(
          `INSERT INTO access (
             service, client, client_type, auth_value, auth_reason,
             indirect_object, last_modified_at, expires_at, app_name
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(service, client, indirect_object) DO UPDATE SET
             client_type = excluded.client_type,
             auth_value = excluded.auth_value,
             auth_reason = excluded.auth_reason,
             last_modified_at = excluded.last_modified_at,
             expires_at = excluded.expires_at,
             app_name = COALESCE(excluded.app_name, access.app_name)`,
        )
        .run(
          entry.service,
          entry.client,
          entry.clientType,
          entry.authValue,
          entry.authReason,
          entry.indirectObject,
          entry.lastModifiedAt,
          entry.expiresAt,
          entry.appName ?? null,
        );
    });
    return entry;
  };

  const remove = (service: TccService, client: string, indirectObject = ''): boolean => {
    let changed = 0;
    userDb.together(() => {
      const res = userDb.raw
        .prepare('DELETE FROM access WHERE service = ? AND client = ? AND indirect_object = ?')
        .run(service, client, indirectObject);
      changed = Number(res.changes ?? 0);
    });
    return changed > 0;
  };

  const reset = (service: TccService | 'all', client?: string): readonly TccEntry[] => {
    const before = queryRows(userDb, service === 'all' ? undefined : service);
    const target = client === undefined ? before : before.filter((e) => e.client === client);
    userDb.together(() => {
      if (service === 'all' && client === undefined) {
        userDb.raw.prepare('DELETE FROM access').run();
      } else if (service === 'all') {
        userDb.raw.prepare('DELETE FROM access WHERE client = ?').run(client!);
      } else if (client === undefined) {
        userDb.raw.prepare('DELETE FROM access WHERE service = ?').run(service);
      } else {
        userDb.raw
          .prepare('DELETE FROM access WHERE service = ? AND client = ?')
          .run(service, client);
      }
    });
    return target;
  };

  const getBooleanPref = (key: string, fallback: boolean): boolean => {
    const row = userDb.raw.prepare('SELECT value FROM prefs WHERE key = ?').get(key) as
      { value?: string } | undefined;
    if (!row?.value) return fallback;
    return row.value === '1' || row.value === 'true';
  };

  const setBooleanPref = (key: string, value: boolean): void => {
    userDb.together(() => {
      userDb.raw
        .prepare(
          `INSERT INTO prefs (key, value) VALUES (?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        )
        .run(key, value ? '1' : '0');
    });
  };

  return {
    userDbPath,
    systemDbPath,
    list,
    get,
    check,
    upsert,
    remove,
    reset,
    getBooleanPref,
    setBooleanPref,
    close: () => {
      systemDb?.close();
      userDb.close();
    },
  };
}
