/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findLegacyHausExports, targets } from './run.js';

const ROOT = resolve(import.meta.dirname, '../..');

describe('K5.3 public export naming', () => {
  it('has no Haus* / HAUS_* compatibility exports in any public package entry', () => {
    expect(targets().length).toBeGreaterThan(20);
    expect(findLegacyHausExports()).toEqual([]);
  });

  it('passes CLI check (`node tooling/aliases/run.ts --check`)', () => {
    expect(() =>
      execFileSync(process.execPath, ['tooling/aliases/run.ts', '--check'], {
        cwd: ROOT,
        stdio: 'pipe',
      }),
    ).not.toThrow();
  });
});
