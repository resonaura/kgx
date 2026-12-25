/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { hueWay, rgba, srgbToLch, type ColorValue, type Srgb } from '@kgx/ir';
import { resolveTheme } from '@kgx/theme';
import {
  leanTo,
  mizu,
  mizuAccentSelection,
  systemColor,
  systemSwatches,
  type SystemAccent,
} from '../src/index.js';

const PLUM = { light: [150, 112, 226], dark: [112, 66, 178] } as const;
const colorsOf = (value: SystemAccent, tint?: typeof PLUM) =>
  resolveTheme(mizu, mizuAccentSelection(mizu, value, true, undefined, tint)).palette.colors;
const lch = (color: ColorValue) => {
  if (color.kind !== 'rgba') throw new Error('not a plain colour');
  return srgbToLch([color.r, color.g, color.b]);
};

describe('a colour that leans to another', () => {
  it('turns a little, and stays exactly as saturated and as bright', () => {
    const other: Srgb = PLUM.light;
    for (const [name, [light]] of Object.entries(systemSwatches)) {
      if (name === 'Neutral') continue;
      const leaned = leanTo(light, other);
      expect(Math.max(...leaned)).toBe(Math.max(...light));
      expect(Math.min(...leaned)).toBe(Math.min(...light));
      const [own, made] = [srgbToLch(light), srgbToLch(leaned)];
      expect(Math.abs(made.l - own.l)).toBeLessThanOrEqual(0.06);
      expect(Math.abs(hueWay(own.h, made.h))).toBeLessThan(0.22);
      const left = (from: number) => Math.abs(hueWay(from, srgbToLch(other).h));
      expect(left(made.h)).toBeLessThanOrEqual(left(own.h) + 0.02);
    }
  });

  it('stays as it is beside gray', () => {
    expect(leanTo([255, 56, 60], [128, 128, 128])).toEqual([255, 56, 60]);
  });
});

describe('a palette over a wallpaper', () => {
  it('changes the accent and the named hues together', () => {
    const [plain, tinted] = [colorsOf('Red'), colorsOf('Red', PLUM)];
    expect(tinted.accent).toEqual(tinted.hueRed);
    expect(tinted.accent).toEqual(systemColor('Red', 'dark', PLUM));
    for (const hue of ['hueRed', 'hueGreen', 'hueBlue', 'hueAmber', 'hueYellow'] as const)
      expect(tinted[hue], hue).not.toEqual(plain[hue]);
    expect(tinted.chart1).toEqual(tinted.hueBlue);
  });

  it('keeps the accent of the design where no other is chosen', () => {
    const tinted = colorsOf('Neutral', PLUM);
    expect(tinted.accent).toEqual(resolveTheme(mizu).palette.colors.accent);
    expect(tinted.hueRed).not.toEqual(colorsOf('Neutral').hueRed);
  });

  it('is the same as before without a tint', () => {
    expect(colorsOf('Red').hueRed).toEqual(rgba(...systemSwatches.Red[1]));
  });
});
