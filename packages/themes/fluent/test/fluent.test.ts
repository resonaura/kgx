/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kgx/theme';
import { rgba } from '@kgx/ir';
import { fluent } from '../src/index.js';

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

describe('fluent (Windows 11 WinUI 3) theme', () => {
  it('resolves every palette × appearance × accessibility combination', () => matrix(fluent));

  it('uses official WinUI 3 radii (4/8), Mica base, and light/dark accents', () => {
    const light = resolveTheme(fluent, { appearance: 'light' });
    const dark = resolveTheme(fluent, { appearance: 'dark' });
    expect(light.theme.name).toBe('Fluent');
    expect(light.palette.radii.control).toBe(4);
    expect(light.palette.radii.card).toBe(8);
    expect(light.palette.radii.panel).toBe(8);
    expect(light.palette.colors.accent).toEqual(rgba(0, 95, 184));
    expect(dark.palette.colors.accent).toEqual(rgba(96, 205, 255));
    expect(light.material('frame')).toMatchObject({ kind: 'backdrop' });
    expect(resolveTheme(fluent, { reducedTransparency: true }).material('frame')).toMatchObject({
      kind: 'solid',
    });
  });
});
