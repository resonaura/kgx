import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kazumigx/theme';
import { metro } from '../src/index.js';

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

describe('metro theme', () => {
  it('resolves every variant × palette × appearance × accessibility combination', () =>
    matrix(metro));

  it('is flat: square, no blur, no shadows, no gradients', () => {
    const r = resolveTheme(metro);
    expect(Object.values(r.palette.radii).every((v) => v === 0)).toBe(true);
    expect(Object.values(r.palette.blur).every((v) => v === 0)).toBe(true);
    const parts: unknown[] = [];
    for (const name of ['button', 'card', 'input', 'switch', 'dialog', 'window']) {
      const component = r.component(name);
      parts.push(component.recipe?.resolve());
      for (const slotName of component.slotNames()) parts.push(component.slot(slotName));
    }
    for (const role of ['control', 'surface', 'card', 'overlay', 'tile'])
      parts.push(r.material(role));
    const json = JSON.stringify(parts);
    expect(json).toContain('"bound"');
    expect(json).not.toMatch(/"shadows"|"gradient"|"backdrop"/);
  });

  it('offers several accent palettes', () => {
    expect(Object.keys(metro.spec.palettes ?? {}).length).toBeGreaterThanOrEqual(5);
  });
});
