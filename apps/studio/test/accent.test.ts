/* SPDX-License-Identifier: Apache-2.0. */
import { expect, it } from 'vitest';
import { rgba } from '@kgx/ir';
import { resolveTheme } from '@kgx/theme';
import { mizu, mizuAccentSelection as accentSelection } from '@kgx/theme-mizu';

it('uses the original neutral palette by default and isolates colored previews', () => {
  const base = resolveTheme(mizu);
  const red = resolveTheme(mizu, accentSelection(mizu, 'Red'));
  const blue = resolveTheme(mizu, accentSelection(mizu, 'Blue'));
  expect(red.palette.colors.accent).not.toEqual(base.palette.colors.accent);
  expect(red.palette.colors.controlAccent).toEqual(red.palette.colors.accent);
  expect(red.palette.colors.accent).not.toEqual(blue.palette.colors.accent);
  expect(blue.palette.radii).toEqual(base.palette.radii);
  expect(resolveTheme(mizu, accentSelection(mizu, 'Neutral'))).toBe(base);
});

it('uses the same system swatch on the accent and active controls in both appearances', () => {
  for (const appearance of ['light', 'dark'] as const) {
    const { colors } = resolveTheme(mizu, {
      ...accentSelection(mizu, 'Yellow'),
      appearance,
    }).palette;
    const expected = rgba(255, appearance === 'light' ? 204 : 214, 0);
    expect(colors.accent).toEqual(expected);
    expect(colors.switchOn).toEqual(expected);
    expect(colors.controlAccent).toEqual(expected);
    expect(colors.accentForeground).toEqual(rgba(0, 0, 0));
  }
});
