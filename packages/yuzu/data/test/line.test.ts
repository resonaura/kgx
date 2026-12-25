/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('fixtures/line.ts', import.meta.url));
const hasBun = spawnSync('bun', ['--version']).status === 0;
let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'yuzu-line-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

// The programs run with this runtime, and it reads the sources of a thread as they are.
describe.skipIf(!hasBun)('the thread that has the data', () => {
  it('answers, says its faults, and ends with all that was saved', () => {
    const out = execFileSync('bun', ['--conditions=development', SCRIPT, folder], {
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(JSON.parse(out)).toEqual({
      empty: null,
      found: ['Sencha'],
      closed: 'The data is closed.',
      again: 1,
      days: [4, 1],
      broken: expect.stringContaining('left alone'),
    });
  }, 40_000);
});
