/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { splitLinks } from '@kgx/desktop/data';

const SCRIPT = fileURLToPath(new URL('fixtures/search.ts', import.meta.url));
const hasBun = spawnSync('bun', ['--version']).status === 0;
let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'yuzu-search-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

// The shell runs with this runtime, and the databases are real ones in threads of their own.
describe.skipIf(!hasBun)('the search over the data of a computer', () => {
  it('finds files, notes and events, and sends only what the person allowed', () => {
    const out = execFileSync('bun', ['--conditions=development', SCRIPT, folder], {
      encoding: 'utf8',
      timeout: 60_000,
    });
    expect(JSON.parse(out)).toEqual({
      files: ['Letter.txt'],
      opened: [
        'notes ~/Documents/Letter.txt',
        'com.kazumigx.yuzuos.files yuzu:reveal/~/Documents/Letter.txt',
      ],
      notes: ['Fruit safe', 'Fruit tea'],
      locked: 'This note is locked.',
      reminder: ['Milk'],
      off: 0,
      before: 0,
      answers: ['In autumn.', 'In autumn.'],
      keys: ['Bearer key', 'Bearer key'],
      orchard: [false, true],
      event: true,
      reports: [],
    });
  }, 70_000);
});

it('gives links to a program as they are, beside files', () => {
  expect(splitLinks(['yuzu:page/Dock', '/a'])).toEqual({
    links: [{ kind: 'page', name: 'Dock' }],
    files: ['/a'],
  });
});
