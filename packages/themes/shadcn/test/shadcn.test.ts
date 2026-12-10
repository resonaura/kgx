import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kazumigx/theme';
import { shadcn, shadcnButtonRecipe } from '../src/index.js';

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

describe('shadcn, shadcnButtonRecipe theme', () => {
  it('resolves every variant × palette × appearance × accessibility combination', () =>
    matrix(shadcn));

  it('button variants follow the shadcn axes', () => {
    expect(shadcnButtonRecipe.resolve({ variant: 'outline' }).border?.width).toBe(1);
    expect(shadcnButtonRecipe.resolve({ size: 'lg' }).layout?.height).toEqual({
      unit: 'px',
      value: 40,
    });
    expect(resolveTheme(shadcn).palette.radii.control).toBe(8);
  });
});
