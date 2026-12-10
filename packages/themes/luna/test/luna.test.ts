import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kazumigx/theme';
import { luna, lunaBlue, lunaOlive, lunaSilver } from '../src/index.js';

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

describe('luna, lunaBlue, lunaOlive, lunaSilver theme', () => {
  it('resolves every variant × palette × appearance × accessibility combination', () =>
    matrix(luna));

  it('each scheme preset picks its palette and caption', () => {
    const ids = [lunaBlue, lunaOlive, lunaSilver].map(
      (p) => resolveTheme(p.theme, p.selection).paletteId,
    );
    expect(ids).toEqual(['blue', 'olive', 'silver']);
    const caption = (v: string) =>
      resolveTheme(luna, { variant: v }).component('window').slot('titlebar');
    expect(caption('blue')).not.toEqual(caption('olive'));
    expect(caption('blue').state).toBe('bound');
  });
});
