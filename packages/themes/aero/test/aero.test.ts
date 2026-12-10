import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kazumigx/theme';
import { SEVEN, aero, aeroDark, aeroSeven, aeroVista } from '../src/index.js';
import { hex } from '../src/seven.js';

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

  it('light Sky takes 7.css control colours; dark keeps deriving its own', () => {
    const light = resolveTheme(aero, aeroSeven.selection).palette.colors;
    expect([light.controlFill, light.controlBorderActive]).toEqual([
      hex('#f2f2f2'),
      hex('#8e8f8f'),
    ]);
    const dark = resolveTheme(aero, aeroDark.selection).palette.colors;
    expect(dark.controlFill).not.toEqual(hex('#f2f2f2'));
  });

  it('buttons use the 7.css hover, pressed, focus and disabled looks', () => {
    const button = resolveTheme(aero).component('button').recipe?.resolve();
    expect(button?.material).toEqual(SEVEN.rest);
    expect(button?.states?.hover?.material).toEqual(SEVEN.hover);
    expect(button?.states?.pressed?.border?.color).toEqual(SEVEN.pressedBorder);
    expect(button?.states?.focus?.shadows).toEqual(SEVEN.focusShadows);
    expect(button?.states?.focus?.shadowPulse).toEqual(SEVEN.focusPulse);
    expect(button?.states?.disabled?.textColor).toEqual(SEVEN.disabledText);
    expect(button?.states?.disabled?.material).toMatchObject({
      color: { kind: 'mix', base: { kind: 'token', name: 'controlFill' } },
    });
  });

  it('text fields colour each side as 7.css does; captions glow', () => {
    const slot = (component: string, name: string) => {
      const r = resolveTheme(aero).component(component).slot(name);
      return r.state === 'bound' && r.binding.kind === 'style' ? r.binding.style : undefined;
    };
    const field = slot('input', 'field');
    const sides = field?.border?.sides;
    expect(field?.border?.color).toEqual(hex('#abadb3'));
    expect(sides?.right?.color).toEqual(hex('#dbdfe6'));
    expect(sides?.bottom?.color).toEqual(hex('#e3e9ef'));
    expect(sides?.left?.color).toEqual(hex('#e2e3ea'));
    expect(field?.states?.focus?.border?.color).toEqual(hex('#3d7bad'));
    expect(field?.states?.disabled?.border?.sides).toBeUndefined();
    expect(slot('window', 'caption')?.typography?.shadows).toEqual(SEVEN.captionGlow);
  });
});
