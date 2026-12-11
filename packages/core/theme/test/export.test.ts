/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { describe, expect, it } from 'vitest';
import { SolidMaterial, colorToken, mixColor, oklch, rgba, transparentColor } from '@kgx/ir';
import {
  THEME_DATA_SCHEMA_VERSION,
  defineTheme,
  defineTokens,
  exportThemeData,
  formatExportedColor,
  resolveTheme,
  resolveThemeColorToSrgb,
} from '../src/index.js';

const sampleTheme = defineTheme({
  id: 'sample',
  name: 'Sample',
  tokens: defineTokens({
    accentBrand: colorToken('accent'),
    radius: { card: 20, control: 10 },
    label: 'hello',
  }),
  geometry: {
    radii: { control: 10, field: 10, inset: 8, card: 20, panel: 28, pill: 999 },
    blur: { sm: 8, md: 16, lg: 24, glass: 20 },
  },
  palettes: {
    ocean: {
      id: 'ocean',
      name: 'Ocean',
      neutral: { hue: 235, chroma: 0.009 },
      accent: { mode: 'chromatic', hue: 242, chroma: 0.17 },
    },
  },
  materials: {
    solid: {
      card: new SolidMaterial(colorToken('card')),
      accentPill: ({ ui }) =>
        new SolidMaterial(mixColor(ui.color('accent'), rgba(255, 255, 255), 0.2)),
      empty: null,
    },
  },
  defaults: { palette: 'ocean', appearance: 'dark', material: 'solid' },
});

describe('exportThemeData', () => {
  it('exports concrete sRGB colors, chartSeries, geometry, materials and tokens', () => {
    const resolved = resolveTheme(sampleTheme, { appearance: 'dark' });
    const data = exportThemeData(resolved);

    expect(data.schemaVersion).toBe(THEME_DATA_SCHEMA_VERSION);
    expect(data.id).toBe('sample');
    expect(data.name).toBe('Sample');
    expect(data.appearance).toBe('dark');
    expect(data.paletteId).toBe('ocean');
    expect(data.materialPolicy).toBe('solid');

    expect(data.colors.background.rgba).toEqual([0, 0, 0, 1]);
    expect(data.colors.background.hex).toBe('#000000');
    expect(data.colors.background.css).toBe('rgb(0, 0, 0)');

    expect(data.chartSeries.length).toBeGreaterThanOrEqual(6);
    for (const c of data.chartSeries) {
      expect(c.hex).toMatch(/^#[0-9a-f]{6}([0-9a-f]{2})?$/);
      expect(c.rgba).toHaveLength(4);
    }

    expect(data.radii.card).toBe(20);
    expect(data.blur.glass).toBe(20);
    expect(data.materials['empty']).toBeNull();
    expect(data.materials['card']).toMatchObject({
      kind: 'solid',
      color: data.colors.card,
    });
    expect(data.tokens['accentBrand']).toEqual(data.colors.accent);
    expect(data.tokens['label']).toBe('hello');
  });

  it('produces deterministic JSON across repeated exports', () => {
    const first = JSON.stringify(
      exportThemeData(resolveTheme(sampleTheme, { appearance: 'light' })),
    );
    const second = JSON.stringify(
      exportThemeData(resolveTheme(sampleTheme, { appearance: 'light' })),
    );
    expect(first).toBe(second);
  });

  it('resolves rgba, oklch, token, mix, transparent, and current colors accurately', () => {
    const { ui } = resolveTheme(sampleTheme, { appearance: 'dark' });
    expect(resolveThemeColorToSrgb(rgba(12, 34, 56, 0.5), ui)).toEqual([12, 34, 56, 0.5]);
    expect(resolveThemeColorToSrgb(transparentColor, ui)).toEqual([0, 0, 0, 0]);
    expect(resolveThemeColorToSrgb({ kind: 'current' }, ui)).toEqual(
      resolveThemeColorToSrgb(ui.color('textPrimary'), ui),
    );
    const ok = resolveThemeColorToSrgb(oklch(0.7, 0.15, 240, 1), ui);
    expect(ok[0]).toBeGreaterThanOrEqual(0);
    expect(ok[2]).toBeGreaterThan(ok[0]);
    expect(ok[3]).toBe(1);

    const mixed = formatExportedColor(
      resolveThemeColorToSrgb(mixColor(rgba(0, 0, 0, 1), rgba(255, 255, 255, 1), 0.5), ui),
    );
    expect(mixed.rgba).toEqual([128, 128, 128, 1]);
    expect(mixed.hex).toBe('#808080');
    expect(mixed.css).toBe('rgb(128, 128, 128)');

    const semi = formatExportedColor([16, 32, 48, 0.5]);
    expect(semi.hex).toBe('#10203080');
    expect(semi.css).toBe('rgba(16, 32, 48, 0.5)');
  });
});
