/* SPDX-License-Identifier: Apache-2.0. */
import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kgx/theme';
import { silk, silkButtonRecipe } from '../src/index.js';

function matrix(theme: KgxTheme): void {
  const r = resolveTheme(theme);
  const variants = Object.keys(theme.spec.variants ?? {});
  const palettes = Object.keys(theme.spec.palettes ?? {});
  for (const variant of variants.length > 0 ? variants : [undefined]) {
    for (const palette of palettes) {
      for (const appearance of ['light', 'dark'] as const) {
        for (const reducedTransparency of [false, true]) {
          const t = resolveTheme(theme, {
            variant,
            palette,
            appearance,
            reducedTransparency,
            highContrast: true,
          });
          for (const role of ['control', 'surface', 'card', 'overlay']) t.material(role);
          expect(t.palette.colors.textPrimary, `${variant}/${palette}/${appearance}`).toBeDefined();
        }
      }
    }
  }
  expect(r.layers[0]).toMatch(/^base/);
}

describe('silk, silkButtonRecipe theme', () => {
  it('resolves every variant × palette × appearance × accessibility combination', () =>
    matrix(silk));

  it('buttons scale on press and default to a solid accent fill', () => {
    const button = silkButtonRecipe.resolve({});
    expect(button.states?.pressed?.transform?.scale).toBe(0.97);
    expect(button.material).toBeDefined();
    expect(silkButtonRecipe.resolve({ variant: 'outline' }).border?.width).toBe(1);
    expect(silkButtonRecipe.resolve({ size: 'lg' }).layout?.height).toEqual({
      unit: 'px',
      value: 44,
    });
    expect(resolveTheme(silk).palette.radii.control).toBe(999);
    expect(resolveTheme(silk, { material: 'blurred' }).material('overlay')).toMatchObject({
      kind: 'backdrop',
    });
    expect(
      resolveTheme(silk, { material: 'blurred', reducedTransparency: true }).material('overlay'),
    ).toMatchObject({ kind: 'solid' });
  });
});
