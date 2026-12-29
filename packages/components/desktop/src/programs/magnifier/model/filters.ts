/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ScreenPicture } from '../../../core/screen/port.js';

export type Rgb = readonly [r: number, g: number, b: number];
/** What dark and light become. */
export interface Duo {
  readonly dark: Rgb;
  readonly light: Rgb;
}
export const TINTS = ['none', 'yellow', 'blue', 'white', 'green', 'red'] as const;
/** Two colours in place of all: yellow on black, blue on yellow and so on. */
export type Tint = (typeof TINTS)[number];

export interface Filters {
  /** All three from -1 to 1. */
  readonly brightness: number;
  readonly contrast: number;
  readonly saturation: number;
  readonly gray: boolean;
  readonly invert: boolean;
  /** Makes dark parts light where there is no lamp. */
  readonly boost: boolean;
  readonly tint: Tint;
}
export const PLAIN: Filters = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  gray: false,
  invert: false,
  boost: false,
  tint: 'none',
};
export const isPlain = (filters: Filters): boolean =>
  JSON.stringify({ ...PLAIN, ...filters }) === JSON.stringify(PLAIN);

/** What each value of a part becomes. */
function curveOf({ brightness, contrast, boost, invert }: Filters): Uint8ClampedArray {
  const table = new Uint8ClampedArray(256);
  // A steep curve at the end, so that writing on grey paper becomes black on white.
  const steep = contrast >= 0 ? 1 + contrast * contrast * 7 + contrast : 1 + contrast * 0.9;
  for (let at = 0; at < 256; at += 1) {
    let value = at / 255;
    if (boost) value = value ** 0.55;
    value += brightness * 0.6;
    value = (value - 0.5) * steep + 0.5;
    table[at] = (invert ? 1 - value : value) * 255;
  }
  return table;
}

/** Shows a picture through the filters, in place. */
export function filtered(picture: ScreenPicture, filters: Filters, duo: Duo | null): ScreenPicture {
  if (isPlain(filters)) return picture;
  const { pixels } = picture;
  const curve = curveOf(filters);
  const { saturation } = filters;
  const rich = filters.gray || duo ? 0 : saturation >= 0 ? 1 + saturation * 2 : 1 + saturation;
  for (let at = 0; at < pixels.length; at += 4) {
    let [r = 0, g = 0, b = 0] = [pixels[at], pixels[at + 1], pixels[at + 2]];
    if (rich !== 1) {
      const gray = r * 0.2126 + g * 0.7152 + b * 0.0722;
      r = gray + (r - gray) * rich;
      g = gray + (g - gray) * rich;
      b = gray + (b - gray) * rich;
    }
    const code = (value: number): number =>
      curve[Math.max(0, Math.min(255, Math.round(value)))] ?? 0;
    r = code(r);
    if (duo) {
      const part = r / 255;
      for (let one = 0; one < 3; one += 1)
        pixels[at + one] =
          (duo.dark[one] ?? 0) + ((duo.light[one] ?? 0) - (duo.dark[one] ?? 0)) * part;
      continue;
    }
    pixels[at] = r;
    pixels[at + 1] = code(g);
    pixels[at + 2] = code(b);
  }
  return picture;
}
