import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kazumigx/theme';
import { rgba } from '@kazumigx/ir';
import { XP, luna, lunaBlue, lunaOlive, lunaSilver } from '../src/index.js';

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

  it('Blue takes XP.css frame and caption; every scheme shares the 28 px caption', () => {
    const style = (variant: string, name: string) => {
      const r = resolveTheme(luna, { variant }).component('window').slot(name);
      return r.state === 'bound' && r.binding.kind === 'style' ? r.binding.style : undefined;
    };
    expect(style('blue', 'frame')?.shadows).toEqual(XP.frame);
    expect(style('blue', 'titlebar')?.material).toEqual(XP.caption);
    expect(style('olive', 'frame')).toBeUndefined();
    // XP.css: light top and left caption edges, darker right, dark-blue title text shadow.
    const blue = style('blue', 'titlebar');
    expect(blue?.border?.sides?.right?.color).not.toEqual(blue?.border?.color);
    expect(blue?.border?.sides?.bottom).toBeUndefined();
    expect(blue?.typography?.shadows).toEqual([
      { offsetX: 1, offsetY: 1, blurRadius: 0, color: rgba(15, 16, 137) },
    ]);
    expect(style('olive', 'titlebar')?.typography?.shadows).toBeUndefined();
    for (const v of ['blue', 'olive', 'silver']) {
      expect(style(v, 'titlebar')?.layout?.height, v).toEqual(
        style('blue', 'titlebar')?.layout?.height,
      );
    }
  });

  it('buttons use the XP.css face, border, hover and focus rings', () => {
    const button = resolveTheme(luna).component('button').recipe?.resolve();
    expect(button?.material).toEqual(XP.buttonFace);
    expect(button?.border?.color).toEqual(XP.buttonBorder);
    expect(button?.states?.hover?.shadows).toEqual(XP.buttonHover);
    expect(button?.states?.focus?.shadows).toEqual(XP.buttonFocus);
    expect(button?.states?.pressed?.material).toEqual(XP.buttonPressed);
  });
});
