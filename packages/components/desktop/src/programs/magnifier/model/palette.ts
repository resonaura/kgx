/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { resolveColorToSrgb } from '@kgx/host';
import { colorToken, rgba, type ColorValue, type UiTheme } from '@kgx/ir';
import type { Duo, Rgb, Tint } from './filters.js';

export const PAPERS = ['system', 'light', 'sepia', 'gray', 'dark', 'yellow', 'blue'] as const;
/** What the reader writes on. */
export type Paper = (typeof PAPERS)[number];

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];
const mixed = (a: Rgb, b: Rgb, part: number): Rgb => [
  a[0] + (b[0] - a[0]) * part,
  a[1] + (b[1] - a[1]) * part,
  a[2] + (b[2] - a[2]) * part,
];

type Hue = 'hueYellow' | 'hueBlue' | 'hueGreen' | 'hueRed' | 'hueOrange';
function hue(theme: UiTheme, name: Hue): Rgb {
  const [r, g, b] = resolveColorToSrgb(colorToken(name), theme);
  return [r, g, b];
}

/** Two colours that differ enough for eyes that see little. */
export function duoOf(tint: Tint, theme: UiTheme): Duo | null {
  switch (tint) {
    case 'none':
      return null;
    // Light writing on black: what is dark on paper becomes the colour.
    case 'yellow':
      return { dark: mixed(hue(theme, 'hueYellow'), WHITE, 0.2), light: BLACK };
    case 'blue':
      return {
        dark: mixed(hue(theme, 'hueBlue'), BLACK, 0.62),
        light: mixed(hue(theme, 'hueYellow'), WHITE, 0.2),
      };
    case 'white':
      return { dark: WHITE, light: mixed(hue(theme, 'hueBlue'), BLACK, 0.62) };
    case 'green':
      return { dark: mixed(hue(theme, 'hueGreen'), WHITE, 0.25), light: BLACK };
    case 'red':
      return { dark: mixed(hue(theme, 'hueRed'), WHITE, 0.2), light: BLACK };
  }
}

const solid = ([r, g, b]: Rgb): ColorValue => rgba(Math.round(r), Math.round(g), Math.round(b), 1);

export interface Sheet {
  readonly ground: ColorValue;
  readonly ink: ColorValue;
}
export function sheetOf(paper: Paper, theme: UiTheme): Sheet {
  const duo = (tint: Tint): Sheet => {
    const { dark, light } = duoOf(tint, theme) ?? { dark: BLACK, light: WHITE };
    return { ground: solid(light), ink: solid(dark) };
  };
  switch (paper) {
    case 'system':
      return { ground: colorToken('surface'), ink: colorToken('textPrimary') };
    case 'light':
      return { ground: solid(WHITE), ink: solid(BLACK) };
    case 'sepia':
      return {
        ground: solid(mixed(WHITE, hue(theme, 'hueOrange'), 0.16)),
        ink: solid(mixed(hue(theme, 'hueOrange'), BLACK, 0.78)),
      };
    case 'gray':
      return { ground: solid(mixed(BLACK, WHITE, 0.3)), ink: solid(mixed(BLACK, WHITE, 0.94)) };
    case 'dark':
      return { ground: solid(BLACK), ink: solid(WHITE) };
    case 'yellow':
    case 'blue':
      return duo(paper);
  }
}
