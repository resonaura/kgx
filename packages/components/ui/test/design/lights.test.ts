/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { hueWay, rgba, srgbToLch, Theme, type ColorValue } from '@kgx/ir';
import { paintLight } from '../../src/tokens/lights.js';

const theme = Theme.preset('kazumi').forAppearance('light');
const lch = (color: ColorValue | undefined) => {
  if (color?.kind !== 'rgba') throw new Error('not a plain colour');
  return srgbToLch([color.r, color.g, color.b]);
};
const HUES = {
  red: rgba(255, 56, 60),
  amber: rgba(255, 172, 0),
  green: rgba(52, 199, 89),
  violet: rgba(150, 112, 226),
};

describe('the paint of the buttons of a window', () => {
  it.each(Object.entries(HUES))('is made from one colour: %s', (_, color) => {
    const paint = paintLight(color, theme);
    const light = (one: ColorValue | undefined) => lch(one).l;
    const aqua = paint.aqua.map(light);
    expect(aqua).toEqual([...aqua].sort((a, b) => a - b));
    expect(light(paint.glass[2])).toBeGreaterThan(light(paint.glass[0]));
    expect(light(paint.aquaBorder)).toBeLessThan(light(paint.aqua[0]));
    expect(light(paint.flatBorder)).toBeLessThan(light(paint.flat));
    expect(Math.abs(hueWay(lch(color).h, lch(paint.flat).h))).toBeLessThan(0.1);
    expect(paint.ink).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
  });

  it('is another one for another colour', () => {
    expect(paintLight(HUES.red, theme)).not.toEqual(paintLight(HUES.violet, theme));
  });
});
