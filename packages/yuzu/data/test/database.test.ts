/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, mkdtempSync, readdirSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../src/index.js';
import { Files } from '../src/sqlite/files.js';

const FIRST = 'CREATE TABLE tea (name TEXT NOT NULL) STRICT';
const SECOND = 'ALTER TABLE tea ADD COLUMN price INTEGER NOT NULL DEFAULT 3';
let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'yuzu-data-'));
  file = join(folder, 'deep/tea.db');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const names = (path: string, migrations: readonly string[]): readonly unknown[] => {
  const database = openDatabase({ file: path, migrations });
  const rows = database.raw.prepare('SELECT * FROM tea').all();
  database.close();
  return rows.map((row) => ({ ...row }));
};
const begin = (): void => {
  const database = openDatabase({ file, migrations: [FIRST] });
  database.raw.exec("INSERT INTO tea VALUES ('Sencha')");
  database.close();
};

describe('a database', () => {
  it('comes to the newest version, with a copy of the one before', () => {
    begin();
    expect(names(file, [FIRST, SECOND])).toEqual([{ name: 'Sencha', price: 3 }]);
    expect(names(`${file}.version-1`, [FIRST])).toEqual([{ name: 'Sencha' }]);
  });

  it('stays as it was where a migration fails, and can be tried again', () => {
    begin();
    const broken = `${SECOND}; INSERT INTO nowhere VALUES (1)`;
    expect(() => openDatabase({ file, migrations: [FIRST, broken] })).toThrow(/nowhere/);
    expect(names(file, [FIRST])).toEqual([{ name: 'Sencha' }]);
    expect(names(file, [FIRST, SECOND])).toHaveLength(1);
  });

  it('is only read where a newer program wrote it', () => {
    begin();
    names(file, [FIRST, SECOND]);
    const database = openDatabase({ file, migrations: [FIRST] });
    expect(database.readOnly).toContain('newer');
    expect(() => database.raw.exec("INSERT INTO tea VALUES ('Hojicha', 1)")).toThrow(/readonly/);
    database.close();
  });

  it('does all of a work or nothing, and leaves no journal behind', () => {
    begin();
    const database = openDatabase({ file, migrations: [FIRST] });
    expect(() =>
      database.together(() => {
        database.raw.exec("INSERT INTO tea VALUES ('Hojicha')");
        throw new Error('no');
      }),
    ).toThrow('no');
    database.close();
    expect(names(file, [FIRST])).toHaveLength(1);
    expect(existsSync(`${file}-wal`)).toBe(false);
  });
});

describe('files beside a database', () => {
  it('are kept once by what is in them, and go when nobody names them for a day', () => {
    const files = new Files(join(folder, 'files'));
    const [one, same, other] = ['a', 'a', 'b'].map((text) => files.put(Buffer.from(text)));
    expect(one).toBe(same);
    expect(files.get(one ?? '')?.toString()).toBe('a');
    expect(files.get('../deep/tea.db')).toBeUndefined();
    files.keep(new Set());
    expect(readdirSync(join(folder, 'files'))).toHaveLength(2);
    const old = new Date(Date.now() - 3 * 86_400_000);
    for (const name of readdirSync(join(folder, 'files')))
      utimesSync(join(folder, 'files', name), old, old);
    files.keep(new Set([other ?? '']));
    expect(readdirSync(join(folder, 'files'))).toEqual([other]);
  });
});
