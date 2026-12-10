import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kazumigx/theme';
import { heroui, herouiButtonRecipe } from '../src/index.js';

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

describe('heroui, herouiButtonRecipe theme', () => {
  it('resolves every variant × palette × appearance × accessibility combination', () =>
    matrix(heroui));

  it('buttons scale on press and default to a solid accent fill', () => {
    const button = herouiButtonRecipe.resolve({});
    expect(button.states?.pressed?.transform?.scale).toBe(0.97);
    expect(button.material).toBeDefined();
    expect(resolveTheme(heroui, { material: 'blurred' }).material('overlay')).toMatchObject({
      kind: 'solid',
      blur: { radius: 16 },
    });
  });
});
