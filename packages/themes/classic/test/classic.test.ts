import { describe, expect, it } from 'vitest';
import { resolveTheme, type KgxTheme } from '@kazumigx/theme';
import { colorToken, rgba } from '@kazumigx/ir';
import {
  CLASSIC_SCHEMES,
  classic,
  classic95,
  classic98,
  classic2000,
  raised,
  sunken,
} from '../src/index.js';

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

describe('Classic palettes and schemes', () => {
  const rgb = (hex: string) => {
    const n = Number.parseInt(hex.slice(1), 16);
    return rgba((n >> 16) & 255, (n >> 8) & 255, n & 255);
  };
  const colors = (palette?: string, variant?: string) =>
    resolveTheme(classic, { palette, variant }).palette.colors;

  it('keeps the Windows 95/98 and 2000 Standard colours exactly', () => {
    const std = colors('standard', '98');
    expect(std.surface).toEqual(rgba(192, 192, 192));
    expect([std.materialRim, std.borderSubtle, std.border, std.materialEdge]).toEqual([
      rgba(255, 255, 255),
      rgba(223, 223, 223),
      rgba(128, 128, 128),
      rgba(0, 0, 0),
    ]);
    expect([std.accent, std.accentHover, std.canvas]).toEqual([
      rgba(0, 0, 128),
      rgba(16, 132, 208),
      rgba(0, 128, 128),
    ]);
    const w2k = colors('standard', '2000');
    expect([w2k.surface, w2k.accent, w2k.accentHover]).toEqual([
      rgba(212, 208, 200),
      rgba(10, 36, 106),
      rgba(166, 202, 240),
    ]);
  });

  it('offers every scheme as a palette that sets the whole bevel, well and caption', () => {
    expect(CLASSIC_SCHEMES).toHaveLength(21);
    expect(new Set(CLASSIC_SCHEMES.map((s) => s.id)).size).toBe(21);
    for (const s of CLASSIC_SCHEMES) {
      const c = colors(s.id);
      expect(c.surface, s.id).toEqual(rgb(s.face));
      expect([c.materialRim, c.borderSubtle, c.border, c.materialEdge], s.id).toEqual(
        [s.highlight, s.light, s.shadow, s.darkShadow].map(rgb),
      );
      expect([c.surfaceSecondary, c.canvas, c.textPrimary], s.id).toEqual(
        [s.well, s.desktop, s.text].map(rgb),
      );
      expect([c.accent, c.accentHover, c.accentForeground], s.id).toEqual(
        [s.title, s.titleEnd, s.titleText].map(rgb),
      );
    }
    expect(colors('windows-2000').accentHover).toEqual(rgb('#a5c7e7'));
    expect(colors('brick').surface).not.toEqual(colors('standard').surface);
  });

  it('draws bevels, wells and captions from palette tokens, never fixed colours', () => {
    const tokens = (...names: Parameters<typeof colorToken>[0][]) =>
      names.map((name) => colorToken(name));
    expect(raised.map((s) => s.color)).toEqual(
      tokens('materialRim', 'materialEdge', 'borderSubtle', 'border'),
    );
    expect(sunken.map((s) => s.color)).toEqual(
      tokens('border', 'materialRim', 'materialEdge', 'borderSubtle'),
    );
    const caption = JSON.stringify(
      resolveTheme(classic, { variant: '98' }).component('window').slot('titlebar'),
    );
    expect(caption).not.toMatch(/"kind":"rgb/);
  });
});
