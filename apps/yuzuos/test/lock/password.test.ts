/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isOwnPassword } from '../../src/lock/password.js';

let folder = '';
let helper = '';

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'yuzu-password-'));
  helper = join(folder, 'helper');
  // Says yes to one word that it reads from the pipe, and no when anything is in its command line.
  await writeFile(
    helper,
    '#!/bin/sh\n[ $# -eq 0 ] || exit 3\nword=$(cat)\n[ "$word" = "yuzu tree" ]\n',
  );
  await chmod(helper, 0o755);
});
afterAll(() => rm(folder, { recursive: true, force: true }));

describe('the password of the person', () => {
  it('is what the helper of the lock screen says it is', async () => {
    expect(await isOwnPassword(helper, 'yuzu tree')).toBe(true);
    expect(await isOwnPassword(helper, 'lemon tree')).toBe(false);
  });

  it('is not asked about when there is none, or when it is longer than any', async () => {
    expect(await isOwnPassword(join(folder, 'missing'), '')).toBe(false);
    expect(await isOwnPassword(join(folder, 'missing'), 'a'.repeat(1025))).toBe(false);
  });

  it('is an error, not a wrong password, when there is nobody to ask', async () => {
    await expect(isOwnPassword(join(folder, 'missing'), 'yuzu tree')).rejects.toThrow();
  });
});
