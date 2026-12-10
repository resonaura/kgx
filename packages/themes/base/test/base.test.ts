import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILTIN_CONTRACTS } from '@kazumigx/contracts';
import { resolveTheme } from '@kazumigx/theme';
import { base } from '../src/index.js';

describe('Base theme', () => {
  const r = resolveTheme(base);

  it('instantiates no decoration for any built-in component', () => {
    for (const contract of BUILTIN_CONTRACTS) {
      const slots: readonly string[] = contract.slots;
      if (!slots.includes('decoration')) continue;
      expect(r.component(contract.name).slot('decoration').state, contract.name).not.toBe('bound');
    }
  });

  it('uses square geometry, no blur, and opaque materials', () => {
    expect(Object.values(r.palette.radii).every((v) => v === 0)).toBe(true);
    expect(Object.values(r.palette.blur).every((v) => v === 0)).toBe(true);
    for (const role of ['control', 'surface', 'card', 'overlay'])
      expect(r.material(role)).toMatchObject({ kind: 'solid' });
  });

  it('keeps a visible focus indicator', () => {
    expect(r.component('button').recipe?.resolve().states?.focus?.border?.width).toBe(2);
  });

  it('does not depend on Mizu', () => {
    const manifest = JSON.parse(
      readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'),
    ) as { dependencies: Record<string, string> };
    expect(Object.keys(manifest.dependencies)).not.toContain('@kazumigx/theme-mizu');
    expect(readFileSync(resolve(import.meta.dirname, '../src/index.ts'), 'utf8')).not.toMatch(
      /theme-mizu|liquid|glass-?rim/i,
    );
  });
});
