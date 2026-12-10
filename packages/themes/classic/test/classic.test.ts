import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kazumigx/theme';
import { classic, classic95, classic98, classic2000, raised, sunken } from '../src/index.js';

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

describe('classic, classic95, classic98, classic2000, raised, sunken theme', () => {
  it('resolves every variant × palette × appearance × accessibility combination', () =>
    matrix(classic));

  it('is square with two-tone bevels, pressed buttons are sunken', () => {
    const r = resolveTheme(classic);
    expect(Object.values(r.palette.radii).every((v) => v === 0)).toBe(true);
    const button = r.component('button').recipe?.resolve();
    expect(button?.shadows).toEqual(raised);
    expect(button?.states?.pressed?.shadows).toEqual(sunken);
    expect(r.component('button').slot('decoration').state).toBe('disabled');
  });

  it('variants change the caption, presets select variants', () => {
    const caption = (v: string) =>
      resolveTheme(classic, { variant: v }).component('window').slot('titlebar');
    expect(caption('95')).not.toEqual(caption('98'));
    expect(caption('98')).not.toEqual(caption('2000'));
    expect([classic95, classic98, classic2000].map((p) => p.selection.variant)).toEqual([
      '95',
      '98',
      '2000',
    ]);
    expect(resolveTheme(classic, { variant: '2000' }).palette.colors.surface).not.toEqual(
      resolveTheme(classic, { variant: '98' }).palette.colors.surface,
    );
  });
});
