/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';

const run = promisify(execFile);
const built = fileURLToPath(new URL('../dist/node/index.js', import.meta.url));

describe.skipIf(!existsSync(built))('the icon thread of a built package', () => {
  it('draws beside the program and lets it end', async () => {
    const { stdout } = await run(
      process.execPath,
      [fileURLToPath(new URL('fixtures/thread.ts', import.meta.url)), pathToFileURL(built).href],
      { timeout: 60_000 },
    );
    expect(stdout.trim()).toBe('ts 256 true');
  }, 60_000);
});
