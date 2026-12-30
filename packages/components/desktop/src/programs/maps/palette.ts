/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type SemanticColorToken, type UiTheme } from '@kgx/ir';
import { resolveColorToSrgb } from '@kgx/host';

type Rgb = readonly [number, number, number];

export interface MapPalette {
  /** Tells one set of colours from another, so painted tiles can be kept by it. */
  readonly key: string;
  readonly dark: boolean;
  readonly land: string;
  readonly town: string;
  readonly park: string;
  readonly wood: string;
  readonly sand: string;
  readonly water: string;
  readonly building: string;
  readonly wall: string;
  readonly shops: string;
  readonly works: string;
  readonly school: string;
  readonly care: string;
  readonly road: string;
  readonly casing: string;
  readonly highway: string;
  readonly path: string;
  readonly rail: string;
  readonly border: string;
  readonly ink: string;
  readonly dim: string;
  readonly halo: string;
  readonly waterInk: string;
  readonly parkInk: string;
  readonly shopInk: string;
  readonly foodInk: string;
  readonly careInk: string;
  readonly schoolInk: string;
  readonly transitInk: string;
  readonly onBadge: string;
  /** Round the pictures on the map. */
  readonly frame: string;
}

const css = (one: Rgb, alpha = 1): string =>
  `rgba(${Math.round(one[0])}, ${Math.round(one[1])}, ${Math.round(one[2])}, ${alpha})`;
const mix = (from: Rgb, to: Rgb, part: number): Rgb => [
  from[0] + (to[0] - from[0]) * part,
  from[1] + (to[1] - from[1]) * part,
  from[2] + (to[2] - from[2]) * part,
];

/** The map takes its colours from the theme, so it follows contrast and light or dark by itself. */
export function mapPalette(theme: UiTheme): MapPalette {
  const of = (name: SemanticColorToken): Rgb => {
    const [red, green, blue] = resolveColorToSrgb(colorToken(name), theme);
    return [red, green, blue];
  };
  const dark = theme.mode === 'dark';
  const ground = of('background');
  const text = of('textPrimary');
  const blue = of('info');
  const green = of('success');
  const orange = of('warning');
  const red = of('critical');
  const purple = mix(blue, red, 0.42);
  const teal = mix(green, blue, 0.4);
  const slate = mix(mix(ground, blue, 0.25), text, 0.18);
  const paper = mix(mix(ground, orange, 0.05), text, 0.03);
  const land = dark ? slate : paper;
  const shade = (to: Rgb, night: number, day: number): Rgb => mix(land, to, dark ? night : day);
  const road = dark ? mix(mix(ground, purple, 0.13), text, 0.14) : mix(ground, text, 0);
  const ink = (to: Rgb): string => css(dark ? mix(to, text, 0.45) : mix(to, text, 0.3));
  const colors = {
    land: css(land),
    town: css(shade(text, 0.05, 0.035)),
    park: css(shade(green, 0.24, 0.26)),
    wood: css(shade(teal, 0.26, 0.3)),
    sand: css(shade(orange, 0.14, 0.16)),
    water: css(dark ? mix(mix(ground, blue, 0.3), teal, 0.1) : mix(ground, blue, 0.32)),
    building: css(shade(dark ? mix(blue, text, 0.55) : text, 0.3, 0.09)),
    wall: css(shade(dark ? mix(blue, text, 0.4) : text, 0.12, 0.18)),
    shops: css(shade(dark ? purple : orange, 0.26, 0.12)),
    works: css(shade(dark ? purple : text, 0.1, 0.06)),
    school: css(shade(orange, 0.12, 0.09)),
    care: css(shade(red, 0.16, 0.09)),
    road: css(road),
    casing: css(dark ? mix(road, land, 0.45) : mix(land, text, 0.14)),
    highway: css(dark ? mix(road, orange, 0.24) : mix(ground, orange, 0.5)),
    path: css(shade(text, 0.24, 0.24)),
    rail: css(shade(text, 0.28, 0.3)),
    border: css(shade(text, 0.36, 0.36)),
    ink: css(text, 0.92),
    dim: css(mix(land, text, dark ? 0.72 : 0.6)),
    halo: css(dark ? mix(land, ground, 0.55) : ground, 0.8),
    waterInk: ink(blue),
    parkInk: ink(green),
    shopInk: ink(dark ? purple : orange),
    foodInk: ink(orange),
    careInk: ink(red),
    schoolInk: ink(mix(orange, text, 0.35)),
    transitInk: ink(blue),
    onBadge: css(ground),
    frame: css(dark ? mix(ground, text, 0.66) : ground),
  };
  return { key: `${theme.mode}:${colors.land}${colors.park}${colors.ink}`, dark, ...colors };
}
