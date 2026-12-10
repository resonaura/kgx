/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { kgxName, moduleExports, renderAliases, targets } from './run.js';

const ROOT = resolve(import.meta.dirname, '../..');
const aliased = targets().filter((t) => renderAliases(t.entry));

describe('kgxName', () => {
  it('maps the Haus prefixes and leaves other names alone', () => {
    expect(kgxName('HausButton')).toBe('KgxButton');
    expect(kgxName('HAUS_DOM_RESET_CSS')).toBe('KGX_DOM_RESET_CSS');
    expect(kgxName('useHausUi')).toBe('useKgxUi');
    expect(kgxName('createHausUiTheme')).toBe('createKgxUiTheme');
    expect(kgxName('HAUS_DARK_PALETTE')).toBeUndefined();
    expect(kgxName('Hausmann')).toBeUndefined();
    expect(kgxName('DomHausBox')).toBeUndefined();
    expect(kgxName('Button')).toBeUndefined();
  });
});

describe('generated aliases', () => {
  it('are current (node tooling/aliases/run.ts --check)', () => {
    expect(() =>
      execFileSync(process.execPath, ['tooling/aliases/run.ts', '--check'], {
        cwd: ROOT,
        stdio: 'pipe',
      }),
    ).not.toThrow();
  });

  it('cover the expected public entries', () => {
    expect(aliased.map((t) => relative(ROOT, t.entry)).sort()).toEqual([
      'packages/components/charts/src/index.ts',
      'packages/components/ui/src/index.ts',
      'packages/components/ui/src/motion.ts',
      'packages/core/host/src/index.ts',
      'packages/core/ir/src/index.ts',
      'packages/renderers/dom/src/index.ts',
      'packages/renderers/mobile/src/compilers.ts',
      'packages/renderers/mobile/src/index.ts',
    ]);
  });

  for (const target of aliased) {
    it(`bind every runtime Haus export to an identical Kgx twin in ${target.pkg} (${relative(ROOT, target.entry)})`, async () => {
      const parsed = moduleExports(target.entry);
      const valueAliases = [...parsed].filter(([name, kind]) => kind === 'value' && kgxName(name));
      if (valueAliases.length === 0) {
        // Type-only aliases are proven by `pnpm typecheck`; nothing exists at runtime.
        expect(readFileSync(target.output, 'utf8')).not.toMatch(/^export \{/m);
        return;
      }
      const mod: Record<string, unknown> = await import(pathToFileURL(target.entry).href);
      // The parser found exactly the runtime values (none missed, none misread as types).
      const hausValues = Object.keys(mod).filter((name) => kgxName(name));
      expect(hausValues.sort()).toEqual(valueAliases.map(([name]) => name).sort());
      for (const name of hausValues) {
        const twin = kgxName(name);
        if (!twin) continue;
        expect.soft(mod[twin], `${twin} should equal ${name}`).toBe(mod[name]);
      }
    });
  }
});
