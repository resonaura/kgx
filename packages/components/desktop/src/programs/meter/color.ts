/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../../core/color/matrix.js';
import {
  clamp,
  codeOf,
  linearOf,
  RGB_SPACES,
  rgbToXyz,
  xyzToLab,
  xyzToRgb,
  type RgbSpaceId,
} from '../../core/color/spaces.js';
import type { PixelArea, ScreenPicture, ScreenPoint, ScreenState } from '../../core/screen/port.js';

/** What the numbers are told in. `native`: as the display gets them. */
export const METER_SPACES = ['native', 'srgb', 'p3', 'adobe', 'generic', 'rec2020', 'lab'] as const;
export type MeterSpace = (typeof METER_SPACES)[number];
export const FORMS = ['decimal', 'hex', 'percent'] as const;
export type Form = (typeof FORMS)[number];
export const ZOOMS = [1, 2, 4, 8] as const;
export type Zoom = (typeof ZOOMS)[number];

/** Sides of the opening: with an odd number of pixels one of them is the middle. */
export const APERTURES = [1, 3, 5, 7, 9, 11, 13, 15] as const;
/** The side of what the lens shows, in points. */
export const LENS = 136;

/** How many pixels fill the lens; an odd number, and those at its edge may be cut. */
export function sideOf(zoom: Zoom): number {
  const whole = Math.ceil(LENS / zoom);
  return whole % 2 === 1 ? whole : whole + 1;
}
export function areaAround({ x, y }: ScreenPoint, side: number): PixelArea {
  const half = (side - 1) / 2;
  return { x: x - half, y: y - half, width: side, height: side };
}

/** The mean of the light of the pixels in the opening, from 0 to 1 in the space of the screen. */
export function meanOf(
  { width, height, pixels }: ScreenPicture,
  aperture: number,
  space: ScreenState['space'],
): Triple | null {
  const { curve } = RGB_SPACES[space];
  const half = (aperture - 1) / 2;
  const [left, top] = [(width - 1) / 2 - half, (height - 1) / 2 - half];
  const sum = [0, 0, 0];
  let count = 0;
  for (let y = Math.max(0, top); y < Math.min(height, top + aperture); y += 1)
    for (let x = Math.max(0, left); x < Math.min(width, left + aperture); x += 1) {
      const at = (y * width + x) * 4;
      // Beyond the edge of the screen there is nothing to measure.
      if (pixels[at + 3] === 0) continue;
      count += 1;
      for (let part = 0; part < 3; part += 1)
        sum[part] = (sum[part] ?? 0) + linearOf(curve, (pixels[at + part] ?? 0) / 255);
    }
  if (count === 0) return null;
  const mean = (part: number): number => codeOf(curve, (sum[part] ?? 0) / count);
  return [mean(0), mean(1), mean(2)];
}

/** The parts of the colour in the space that is asked for: from 0 to 1, or L*, a* and b*. */
export function partsIn(color: Triple, from: RgbSpaceId, space: MeterSpace): Triple {
  if (space === 'native' || space === from) return color;
  const xyz = rgbToXyz(from, color);
  if (space === 'lab') return xyzToLab(xyz);
  const [r, g, b] = xyzToRgb(space, xyz);
  return [clamp(r), clamp(g), clamp(b)];
}

export const LABELS = (space: MeterSpace): readonly [string, string, string] =>
  space === 'lab' ? ['L*', 'a*', 'b*'] : ['R', 'G', 'B'];

const plain = (value: number, digits: number, locale: string): string => {
  // There is no −0.00.
  const rounded = Number(value.toFixed(digits)) || 0;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(rounded);
};
const byte = (part: number): number => Math.round(clamp(part) * 255);
const pair = (part: number): string => byte(part).toString(16).toUpperCase().padStart(2, '0');

/** A part of the colour as it is shown. L*a*b* has only one way to be written. */
export function written(part: number, space: MeterSpace, form: Form, locale: string): string {
  if (space === 'lab') return plain(part, 2, locale);
  if (form === 'hex') return pair(part);
  return form === 'percent' ? plain(part * 100, 1, locale) : String(byte(part));
}
/** The whole colour for another program, whose numbers have a point. */
export function copied(parts: Triple, space: MeterSpace, form: Form): string {
  if (space !== 'lab' && form === 'hex') return `#${parts.map(pair).join('')}`;
  return parts.map((part) => written(part, space, form, 'en-US')).join(' ');
}
