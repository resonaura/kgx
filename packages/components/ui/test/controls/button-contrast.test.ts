/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { createKgxUiTheme } from '../support/index.js';
import { colorToken, mixColor, rgba } from '@kgx/ir';
import { buttonInk, inkOn } from '../../src/primitives/kit/button/contrast.js';
import { resolveColorToSrgb } from '@kgx/host';

function luminance(channels: readonly number[]) {
  const linear = channels
    .slice(0, 3)
    .map((value) =>
      value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4,
    );
  return (linear[0] ?? 0) * 0.2126 + (linear[1] ?? 0) * 0.7152 + (linear[2] ?? 0) * 0.0722;
}

it('chooses readable ink across the sRGB gamut, themes, tokens and translucent mixed accents', () => {
  for (const mode of ['dark', 'light'] as const) {
    const theme = createKgxUiTheme(mode);
    const fills = [
      colorToken('controlAccent'),
      mixColor(rgba(255, 210, 0, 0.5), rgba(20, 20, 180, 0.8), 0.4),
    ];
    for (let r = 0; r <= 255; r += 17)
      for (let g = 0; g <= 255; g += 17)
        for (let b = 0; b <= 255; b += 17) fills.push(rgba(r, g, b, 1));
    for (const fill of fills) {
      const ink = resolveColorToSrgb(buttonInk(fill, theme), theme);
      const [r, g, b, a] = resolveColorToSrgb(fill, theme),
        bg = resolveColorToSrgb(theme.color('canvas'), theme);
      const l = luminance([
          r * a + bg[0] * (1 - a),
          g * a + bg[1] * (1 - a),
          b * a + bg[2] * (1 - a),
        ]),
        text = luminance(ink);
      const ratio = (Math.max(l, text) + 0.05) / (Math.min(l, text) + 0.05);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  }
});

it('takes the ink that was chosen for the accent, on the accent only', () => {
  const chosen = rgba(255, 255, 255, 1);
  const blue = rgba(0, 136, 255, 1);
  const base = createKgxUiTheme('light');
  const theme = {
    ...base,
    color: (name: Parameters<typeof base.color>[0]) =>
      name === 'accent' || name === 'controlAccent'
        ? blue
        : name === 'accentForeground'
          ? chosen
          : base.color(name),
  };
  expect(inkOn(colorToken('controlAccent'), theme)).toEqual(chosen);
  expect(inkOn(rgba(20, 150, 255, 1), theme, colorToken('controlAccent'))).toEqual(chosen);
  const other = rgba(0, 200, 90, 1);
  expect(inkOn(other, theme)).toEqual(buttonInk(other, theme));
});
