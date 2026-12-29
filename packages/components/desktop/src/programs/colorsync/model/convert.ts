/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../../../core/color/matrix.js';
import {
  clamp,
  fromHex,
  hslToRgb,
  labToXyz,
  rgbToHsl,
  toHex,
  xyzToLab,
} from '../../../core/color/spaces.js';
import { waysOf, type Intent } from '../../../core/icc/transform.js';
import type { Profile } from '../../../core/icc/profile.js';

export const MODELS = ['rgb', 'cmyk', 'lab', 'xyz', 'hsl', 'hex'] as const;
export type Model = (typeof MODELS)[number];

export interface Channel {
  readonly name: string;
  readonly least: number;
  readonly most: number;
  readonly places: number;
}
const channel = (name: string, most: number, places = 0, least = 0): Channel => ({
  name,
  least,
  most,
  places,
});
export const CHANNELS_OF: Readonly<Record<Model, readonly Channel[]>> = {
  rgb: [channel('R', 255), channel('G', 255), channel('B', 255)],
  cmyk: [channel('C', 100, 1), channel('M', 100, 1), channel('Y', 100, 1), channel('K', 100, 1)],
  lab: [channel('L*', 100, 2), channel('a*', 127, 2, -128), channel('b*', 127, 2, -128)],
  xyz: [channel('X', 100, 2), channel('Y', 100, 2), channel('Z', 100, 2)],
  hsl: [channel('H', 360, 1), channel('S', 100, 1), channel('L', 100, 1)],
  hex: [channel('R', 255), channel('G', 255), channel('B', 255)],
};
/** The kind of profile that a model needs, or none where its numbers stand for themselves. */
export const spaceOf = (model: Model): 'RGB' | 'CMYK' | null =>
  model === 'cmyk' ? 'CMYK' : model === 'lab' || model === 'xyz' ? null : 'RGB';

const three = ([a = 0, b = 0, c = 0]: readonly number[]): Triple => [a, b, c];
const byte = (value: number): number => value / 255;
const hundredth = (value: number): number => value / 100;

/** What the numbers of a side mean, as Lab under D50. Null where the profile does not say. */
export function toLab(
  model: Model,
  values: readonly number[],
  profile: Profile | undefined,
  intent: Intent,
): Triple | null {
  if (model === 'lab') return three(values);
  if (model === 'xyz') return xyzToLab(three(values.map(hundredth)));
  const ways = profile && waysOf(profile, intent);
  if (!ways?.toLab) return null;
  if (model === 'cmyk') return ways.toLab(values.map(hundredth));
  const [h, s, l] = three(values);
  return ways.toLab(model === 'hsl' ? hslToRgb([h, hundredth(s), hundredth(l)]) : values.map(byte));
}

export interface Converted {
  readonly values: readonly number[];
  /** The space does not have this colour, and the nearest one is shown. */
  readonly outside: boolean;
}
const SLIP = 0.004;

export function fromLab(
  model: Model,
  lab: Triple,
  profile: Profile | undefined,
  intent: Intent,
): Converted | null {
  if (model === 'lab') return { values: lab, outside: false };
  if (model === 'xyz') return { values: labToXyz(lab).map((one) => one * 100), outside: false };
  const ways = profile && waysOf(profile, intent);
  const found = ways?.fromLab?.(lab);
  if (!found) return null;
  const inside = found.map((one) => clamp(one));
  const back = model === 'cmyk' ? ways?.toLab?.(inside) : undefined;
  const outside = back
    ? Math.hypot(back[0] - lab[0], back[1] - lab[1], back[2] - lab[2]) > 6
    : found.some((one) => one < -SLIP || one > 1 + SLIP);
  if (model === 'cmyk') return { values: inside.map((one) => one * 100), outside };
  if (model === 'hsl') {
    const [h, s, l] = rgbToHsl(three(inside));
    return { values: [h, s * 100, l * 100], outside };
  }
  return { values: inside.map((one) => one * 255), outside };
}

export const hexOf = (values: readonly number[]): string => toHex(three(values.map(byte)));
export const valuesOfHex = (text: string): readonly number[] | null =>
  fromHex(text)?.map((one) => one * 255) ?? null;

export const shown = (value: number, { places }: Channel): string => {
  const text = value.toFixed(places);
  return Number(text) === 0 ? (0).toFixed(places) : text;
};
