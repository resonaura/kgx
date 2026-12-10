import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kazumigx/theme';
import { aero, aeroDark, aeroSeven, aeroVista } from '../src/index.js';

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

describe('aero, aeroDark, aeroSeven, aeroVista theme', () => {
  it('resolves every variant × palette × appearance × accessibility combination', () =>
    matrix(aero));

  it('frames are translucent backdrop glass, opaque under reduced transparency', () => {
    expect(resolveTheme(aero).material('frame')).toMatchObject({ kind: 'backdrop' });
    expect(resolveTheme(aero, { reducedTransparency: true }).material('frame')).toMatchObject({
      kind: 'solid',
    });
  });

  it('variants patch one material role without dropping the others', () => {
    const vista = resolveTheme(aero, aeroVista.selection);
    const seven = resolveTheme(aero, aeroSeven.selection);
    expect(vista.material('frame')).not.toEqual(seven.material('frame'));
    expect(vista.material('control')).toMatchObject({ kind: 'gradient' });
  });

  it('Aero Dark is a preset over the same theme with a darker frame', () => {
    expect(aeroDark.theme).toBe(aero);
    const dark = resolveTheme(aero, aeroDark.selection);
    expect(dark.appearance).toBe('dark');
    expect(dark.material('frame')).not.toEqual(
      resolveTheme(aero, aeroSeven.selection).material('frame'),
    );
  });
});
