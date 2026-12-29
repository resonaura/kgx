/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../color/matrix.js';
import { clamp, D50, difference, labToXyz, xyzToLab } from '../color/spaces.js';
import { gridTag, printerProfile } from './write.js';

/**
 * Sixteen patches of a usual coated press, as Lab under D50: which inks lie on the paper, and what
 * is seen. All other colours are counted from them (Neugebauer, with the factor of Yule and Nielsen).
 */
const PATCHES: Readonly<Record<string, Triple>> = {
  '': [95, 0, -2],
  c: [55, -36, -50],
  m: [48, 74, -4],
  y: [89, -5, 92],
  cm: [24, 20, -46],
  cy: [50, -66, 26],
  my: [47, 68, 48],
  cmy: [23, 0, 0],
  k: [16, 0, 0],
  ck: [11, -4, -6],
  mk: [10, 6, -1],
  yk: [14, -1, 6],
  cmk: [7, 2, -6],
  cyk: [10, -7, 3],
  myk: [9, 6, 4],
  cmyk: [6, 0, 0],
};
const SPREAD = 2;
/** Dots of ink become wider on paper: half of it covers about two thirds. */
const wider = (ink: number): number => clamp(ink) ** 0.72;
const INKS = ['c', 'm', 'y', 'k'] as const;
const PAPER = labToXyz([95, 0, -2]);

const LIGHTS = Array.from({ length: 16 }, (_, at): Triple => {
  const key = INKS.filter((__, one) => at & (1 << one)).join('');
  const [x, y, z] = labToXyz(PATCHES[key] ?? [0, 0, 0]);
  // White paper is white for the profile: only the absolute intent tells what it is like.
  const part = (value: number, white: number): number => (value / white) ** (1 / SPREAD);
  return [part(x, PAPER[0]), part(y, PAPER[1]), part(z, PAPER[2])];
});

export function pressLab(inks: readonly number[]): Triple {
  const covers = INKS.map((_, one) => wider(inks[one] ?? 0));
  const sum: [number, number, number] = [0, 0, 0];
  LIGHTS.forEach((light, at) => {
    const share = covers.reduce((all, one, ink) => all * (at & (1 << ink) ? one : 1 - one), 1);
    for (const one of [0, 1, 2] as const) sum[one] += share * light[one];
  });
  return xyzToLab([
    sum[0] ** SPREAD * D50[0],
    sum[1] ** SPREAD * D50[1],
    sum[2] ** SPREAD * D50[2],
  ]);
}

/** How much black goes into a colour of this lightness: none until it is rather dark. */
const blackFor = ([l, a, b]: Triple): number =>
  clamp((62 - l) / 56) ** 1.5 * clamp(1.15 - Math.hypot(a, b) / 90);

/** The inks that come nearest to a colour. */
export function pressInks(
  lab: Triple,
  from: readonly number[] = [0.4, 0.4, 0.4],
): readonly number[] {
  const k = blackFor(lab);
  let inks = from.slice(0, 3);
  const miss = (at: readonly number[]): number => difference(pressLab([...at, k]), lab);
  let left = miss(inks);
  // Down the hill with steps that become shorter: there are three inks and no other valley.
  for (let step = 0.25; step > 0.002;) {
    let better = false;
    for (const one of [0, 1, 2])
      for (const by of [step, -step]) {
        const next = inks.map((ink, at) => (at === one ? clamp(ink + by) : ink));
        const now = miss(next);
        if (now < left - 1e-6) [inks, left, better] = [next, now, true];
      }
    if (!better) step /= 2;
  }
  return [...inks, k];
}

/** The old `mft2` counts Lab up to 65280. */
const LESS = 65_280 / 65_535;
const encoded = ([l, a, b]: Triple): Triple => [
  (l / 100) * LESS,
  ((a + 128) / 255) * LESS,
  ((b + 128) / 255) * LESS,
];
const decoded = ([l = 0, a = 0, b = 0]: readonly number[]): Triple => [
  (l / LESS) * 100,
  (a / LESS) * 255 - 128,
  (b / LESS) * 255 - 128,
];

export function pressProfile(name: string): Uint8Array {
  let last: readonly number[] = [0.4, 0.4, 0.4];
  const inks = (at: readonly number[]) => {
    const lab = decoded(at);
    // The colour beside the last one is near to it, except where a row begins.
    const found = pressInks([clamp(lab[0], 0, 100), lab[1], lab[2]], last);
    last = at[2] === 1 ? [0.4, 0.4, 0.4] : found;
    return found;
  };
  return printerProfile({
    name,
    space: 'CMYK',
    white: PAPER,
    toPcs: gridTag(4, 3, 9, (at) => encoded(pressLab(at))),
    fromPcs: gridTag(3, 4, 17, inks),
    gamut: gridTag(3, 1, 9, (at) => {
      const lab = decoded(at);
      return [difference(pressLab(pressInks(lab)), lab) > 4 ? 1 : 0];
    }),
  });
}
