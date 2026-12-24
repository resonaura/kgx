/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { GradientMaterial, rgba, type ColorValue } from '@kgx/ir';

type Color = readonly [number, number, number];

/** Wallpapers of our own: gradients, so that they are sharp at any size and need no files. */
const PICTURES = {
  dawn: {
    angle: 155,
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
  Record<string, { angle: number; light: readonly Color[]; dark: readonly Color[] }>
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

const average = (colors: readonly Color[]): ColorValue => {
  const mean = (channel: 0 | 1 | 2): number =>
    Math.round(colors.reduce((sum, color) => sum + color[channel], 0) / colors.length);
  return rgba(mean(0), mean(1), mean(2));
};
const TINTS = new Map(
  Object.entries(PICTURES).map(([name, { light, dark }]) => [
    name,
    { light: average(light), dark: average(dark) },
  ]),
);

/** The colour of a wallpaper as a whole, for windows that take a little of it. */
export const wallpaperTint = (name: WallpaperName, dark: boolean): ColorValue | undefined =>
  TINTS.get(name)?.[dark ? 'dark' : 'light'];

/** The mode in which text reads on the top of a wallpaper, for the menu bar. */
export function wallpaperTop(name: WallpaperName, dark: boolean): 'light' | 'dark' {
  const [[r, g, b]] = dark ? PICTURES[name].dark : PICTURES[name].light;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? 'light' : 'dark';
}
