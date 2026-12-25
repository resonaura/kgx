/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { GradientMaterial, rgba, type ColorValue } from '@kgx/ir';
import type { SwatchTint } from '@kgx/theme-mizu';
import type { WindowTint } from '@kgx/ui';

type Color = readonly [number, number, number];

/** Wallpapers of our own: gradients, so that they are sharp at any size and need no files. */
const PICTURES = {
  dawn: {
    angle: 155,
    tint: { light: [150, 112, 226], dark: [112, 66, 178] },
    light: [
      [122, 178, 232],
      [214, 190, 226],
      [255, 196, 160],
    ],
    dark: [
      [18, 30, 78],
      [96, 60, 136],
      [214, 122, 100],
    ],
  },
  yuzu: {
    angle: 160,
    tint: { light: [240, 186, 60], dark: [156, 104, 20] },
    light: [
      [250, 226, 120],
      [246, 190, 90],
      [150, 200, 130],
    ],
    dark: [
      [92, 74, 14],
      [120, 70, 20],
      [22, 58, 36],
    ],
  },
  sea: {
    angle: 180,
    tint: { light: [52, 156, 214], dark: [14, 92, 148] },
    light: [
      [168, 220, 240],
      [96, 180, 210],
      [40, 120, 170],
    ],
    dark: [
      [8, 22, 46],
      [14, 62, 96],
      [20, 110, 130],
    ],
  },
  stone: {
    angle: 170,
    tint: { light: [118, 128, 150], dark: [60, 68, 88] },
    light: [
      [226, 228, 232],
      [200, 204, 212],
      [170, 176, 188],
    ],
    dark: [
      [44, 46, 54],
      [30, 32, 38],
      [18, 19, 24],
    ],
  },
} as const satisfies Readonly<
  Record<
    string,
    {
      angle: number;
      /** What windows over it take on: a gradient as a whole is close to gray. */
      tint: { light: Color; dark: Color };
      light: readonly Color[];
      dark: readonly Color[];
    }
  >
>;

export type WallpaperName = keyof typeof PICTURES;
export const WALLPAPERS: readonly { readonly id: WallpaperName; readonly name: string }[] = [
  { id: 'dawn', name: 'Dawn' },
  { id: 'yuzu', name: 'Yuzu' },
  { id: 'sea', name: 'Sea' },
  { id: 'stone', name: 'Stone' },
];

export const isWallpaper = (value: unknown): value is WallpaperName =>
  typeof value === 'string' && Object.hasOwn(PICTURES, value);

export function wallpaperMaterial(name: WallpaperName, dark: boolean): GradientMaterial {
  const { angle, light, dark: night } = PICTURES[name];
  const colors: readonly Color[] = dark ? night : light;
  return new GradientMaterial(
    colors.map(([r, g, b], index): { offset: number; color: ColorValue } => ({
      offset: index / (colors.length - 1),
      color: rgba(r, g, b),
    })),
    angle,
  );
}

const colorOf = ([red, green, blue]: Color): ColorValue => rgba(red, green, blue);
/** How much more of it windows take than of an accent. */
const TINT_STRENGTH = { light: 1.6, dark: 2.6 } as const;
const TINTS = new Map(
  Object.entries(PICTURES).map(([name, { tint }]) => [
    name,
    {
      light: { color: colorOf(tint.light), strength: TINT_STRENGTH.light },
      dark: { color: colorOf(tint.dark), strength: TINT_STRENGTH.dark },
    },
  ]),
);

/** The colour of a wallpaper for the windows over it. The same object every time. */
export const wallpaperTint = (name: WallpaperName, dark: boolean): WindowTint | undefined =>
  TINTS.get(name)?.[dark ? 'dark' : 'light'];

/** What the named colours lean to over a wallpaper. The same object every time. */
export const wallpaperHue = (name: WallpaperName): SwatchTint => PICTURES[name].tint;

/** The colour that dark icons take on over a wallpaper, as a hex colour. */
export const wallpaperWash = (name: WallpaperName): string =>
  `#${PICTURES[name].tint.dark.map((part) => part.toString(16).padStart(2, '0')).join('')}`;

/** The mode in which text reads on the top of a wallpaper, for the menu bar. */
export function wallpaperTop(name: WallpaperName, dark: boolean): 'light' | 'dark' {
  const [[r, g, b]] = dark ? PICTURES[name].dark : PICTURES[name].light;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? 'light' : 'dark';
}
