/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kgx/theme';
import { acryl } from '../src/index.js';

function matrix(theme: KgxTheme): void {
  const r = resolveTheme(theme);
  const palettes = Object.keys(theme.spec.palettes ?? {});
  for (const palette of palettes) {
    for (const appearance of ['light', 'dark'] as const) {
      for (const reducedTransparency of [false, true]) {
        const t = resolveTheme(theme, {
          palette,
          appearance,
          reducedTransparency,
          highContrast: true,
        });
        for (const role of ['control', 'surface', 'card', 'overlay', 'frame']) t.material(role);
        expect(t.palette.colors.textPrimary, `${palette}/${appearance}`).toBeDefined();
      }
    }
  }
  expect(r.layers[0]).toMatch(/^base/);
}

describe('acryl (Windows 10 Fluent) theme', () => {
  it('resolves every palette × appearance × accessibility combination', () => matrix(acryl));

  it('uses sharp 0px structural corners and acrylic backdrop with solid fallback', () => {
    const r = resolveTheme(acryl);
    expect(r.theme.name).toBe('Acryl');
    expect(r.palette.radii.control).toBe(0);
    expect(r.palette.radii.panel).toBe(0);
    expect(r.material('frame')).toMatchObject({ kind: 'backdrop' });
    expect(resolveTheme(acryl, { reducedTransparency: true }).material('frame')).toMatchObject({
      kind: 'solid',
    });
  });
});
