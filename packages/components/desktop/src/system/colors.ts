/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * What the whole screen goes through before the person sees it, as one matrix: warm colours at
 * night, filters for eyes that see colours another way, and inverted colours. Four rows of five
 * numbers, as SVG and the engines take them: how much of red, green, blue, alpha and of nothing.
 */
export type ColorMatrix = readonly number[];

/** Three rows of three, for colours without their alpha. */
type Mix = readonly number[];

const SAME: Mix = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const PLAIN: ColorMatrix = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

const at = (mix: Mix, index: number): number => mix[index] ?? 0;

const times = (after: Mix, before: Mix): Mix =>
  Array.from({ length: 9 }, (_, index) => {
    const [row, column] = [Math.floor(index / 3) * 3, index % 3];
    return (
      at(after, row) * at(before, column) +
      at(after, row + 1) * at(before, column + 3) +
      at(after, row + 2) * at(before, column + 6)
    );
  });

const between = (from: Mix, to: Mix, part: number): Mix =>
  Array.from({ length: 9 }, (_, index) => at(from, index) * (1 - part) + at(to, index) * part);

const colors = (mix: Mix, shift = 0): ColorMatrix => [
  ...[0, 3, 6].flatMap((row) => [at(mix, row), at(mix, row + 1), at(mix, row + 2), 0, shift]),
  0,
  0,
  0,
  1,
  0,
];

/** One after the other. */
export function chain(first: ColorMatrix, then: ColorMatrix): ColorMatrix {
  return Array.from({ length: 20 }, (_, index) => {
    const [row, column] = [Math.floor(index / 5) * 5, index % 5];
    let sum = column === 4 ? at(then, row + 4) : 0;
    for (let k = 0; k < 4; k += 1) sum += at(then, row + k) * at(first, k * 5 + column);
    return sum;
  });
}

/** How light a colour is, by the parts of sRGB. */
const LIGHT = [0.2126, 0.7152, 0.0722] as const;
const GRAY: Mix = [...LIGHT, ...LIGHT, ...LIGHT];

/** What people without one kind of cone see, by Machado, Oliveira and Fernandes (2009). */
const SEEN = {
  protanopia: [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
  ],
  deuteranopia: [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
  ],
  tritanopia: [
    1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
  ],
} as const satisfies Readonly<Record<string, Mix>>;

/** Where the part that they do not see goes, so that they do. */
const MOVED: Readonly<Record<keyof typeof SEEN, Mix>> = {
  protanopia: [0, 0, 0, 0.7, 1, 0, 0.7, 0, 1],
  deuteranopia: [1, 0.7, 0, 0, 0, 0, 0, 0.7, 1],
  tritanopia: [1, 0, 0.7, 0, 1, 0.7, 0, 0, 0],
};

export const FILTERS = [
  'none',
  'grayscale',
  'protanopia',
  'deuteranopia',
  'tritanopia',
  'tint',
] as const;
export type FilterKind = (typeof FILTERS)[number];

/** Red, green and blue from 0 to 1. */
export type Rgb = readonly [number, number, number];

/** `strength` is from 0 to 1; `tint` counts for the filter of that name. */
export function filterColors(
  kind: FilterKind,
  strength: number,
  tint: Rgb = [1, 1, 1],
): ColorMatrix {
  if (kind === 'none') return PLAIN;
  if (kind === 'grayscale') return colors(between(SAME, GRAY, strength));
  if (kind === 'tint') {
    const inked: Mix = tint.flatMap((part) => LIGHT.map((light) => light * part));
    return colors(between(SAME, inked, strength));
  }
  const lost = Array.from({ length: 9 }, (_, i) => at(SAME, i) - at(SEEN[kind], i));
  const helped = times(MOVED[kind], lost);
  return colors(Array.from({ length: 9 }, (_, i) => at(SAME, i) + at(helped, i) * strength));
}

const COOLEST = 6500;
const WARMEST = 2700;

/** The white of a lamp of this many kelvin, after Tanner Helland. Daylight gives a plain white. */
export function whiteOf(kelvin: number): Rgb {
  const hundreds = kelvin / 100;
  const part = (value: number) => Math.max(0, Math.min(1, value / 255));
  if (hundreds >= COOLEST / 100) return [1, 1, 1];
  return [
    1,
    part(99.4708025861 * Math.log(hundreds) - 161.1195681661),
    hundreds <= 19 ? 0 : part(138.5177312231 * Math.log(hundreds - 10) - 305.0447927307),
  ];
}

/** `warmth` is from 0, which changes nothing, to 1. */
export function warmColors(warmth: number): ColorMatrix {
  const [r, g, b] = whiteOf(COOLEST - (COOLEST - WARMEST) * warmth);
  return colors([r, 0, 0, 0, g, 0, 0, 0, b]);
}

/** All colours the other way round. A smart one turns the hues back, so that red stays red. */
export function invertedColors(smart: boolean): ColorMatrix {
  const turned = colors([-1, 0, 0, 0, -1, 0, 0, 0, -1], 1);
  if (!smart) return turned;
  // Half a turn around the greys: twice the grey, less the colour itself.
  const back = Array.from({ length: 9 }, (_, i) => 2 * at(GRAY, i) - at(SAME, i));
  return chain(turned, colors(back));
}

export const dimmedColors = (by: number): ColorMatrix =>
  colors(SAME.map((part) => part * (1 - by)));

export const isPlain = (matrix: ColorMatrix): boolean =>
  matrix.every((part, index) => Math.abs(part - at(PLAIN, index)) < 1e-4);

/** On the way from one to another. */
export const mixColors = (from: ColorMatrix, to: ColorMatrix, part: number): ColorMatrix =>
  from.map((value, index) => value + (at(to, index) - value) * part);
