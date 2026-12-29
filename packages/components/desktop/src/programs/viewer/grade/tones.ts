/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CurvePoint, PhotoEditState, ToneCurves, ToneLevels } from '../types.js';

type Table = Uint8ClampedArray;

export const PLAIN_LEVELS: ToneLevels = { black: 0, middle: 1, white: 255 };
export const PLAIN_CURVE: readonly CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];
export const PLAIN_CURVES: ToneCurves = {
  all: PLAIN_CURVE,
  red: PLAIN_CURVE,
  green: PLAIN_CURVE,
  blue: PLAIN_CURVE,
};

const isPlain = (points: readonly CurvePoint[]): boolean => points.every(({ x, y }) => x === y);

export const areCurvesPlain = ({ all, red, green, blue }: ToneCurves): boolean =>
  [all, red, green, blue].every(isPlain);

export const areTonesPlain = ({ levels, curves, adjustments }: PhotoEditState): boolean =>
  adjustments.blackPoint === 0 &&
  levels.black === 0 &&
  levels.middle === 1 &&
  levels.white === 255 &&
  areCurvesPlain(curves);

/** The height of a curve at a place. It never turns back between two of its points. */
export function curveAt(points: readonly CurvePoint[], at: number): number {
  const last = points.length - 1;
  const first = points[0];
  const end = points[last];
  if (!first || !end) return at;
  if (at <= first.x) return first.y;
  if (at >= end.x) return end.y;
  const index = points.findIndex((point) => point.x > at) - 1;
  const slope = (one: number): number => {
    const [a, b] = [points[one], points[one + 1]];
    return a && b ? (b.y - a.y) / Math.max(1e-6, b.x - a.x) : 0;
  };
  const tangent = (one: number): number => {
    if (one === 0) return slope(0);
    if (one === last) return slope(last - 1);
    const [before, after] = [slope(one - 1), slope(one)];
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  const [a, b] = [points[index], points[index + 1]];
  if (!a || !b) return at;
  const wide = b.x - a.x;
  const t = (at - a.x) / wide;
  const back = 1 - t;
  return (
    a.y * (1 + 2 * t) * back * back +
    tangent(index) * wide * t * back * back +
    b.y * t * t * (3 - 2 * t) -
    tangent(index + 1) * wide * t * t * back
  );
}

/** What each value of red, green and blue becomes, or null where all stays. */
export function tablesOf(edit: PhotoEditState): readonly [Table, Table, Table] | null {
  if (areTonesPlain(edit)) return null;
  const { levels, curves } = edit;
  const low = levels.black + edit.adjustments.blackPoint * 0.6;
  const span = Math.max(1, levels.white - low);
  const of = (own: readonly CurvePoint[]): Table =>
    Uint8ClampedArray.from({ length: 256 }, (_, value) => {
      const spread = Math.max(0, Math.min(1, (value - low) / span)) ** (1 / levels.middle);
      return curveAt(own, curveAt(curves.all, spread)) * 255;
    });
  return [of(curves.red), of(curves.green), of(curves.blue)];
}

/** Levels that leave out the thinnest ends: half a percent of all pixels on each side. */
export function autoLevelsOf(pixels: Uint8Array | Uint8ClampedArray): ToneLevels {
  const bins = new Uint32Array(256);
  let total = 0;
  const step = Math.max(1, Math.floor(pixels.length / 4 / 40_000)) * 4;
  for (let at = 0; at + 3 < pixels.length; at += step) {
    if ((pixels[at + 3] ?? 0) < 8) continue;
    const luma =
      0.2126 * (pixels[at] ?? 0) + 0.7152 * (pixels[at + 1] ?? 0) + 0.0722 * (pixels[at + 2] ?? 0);
    const bin = Math.round(luma);
    bins[bin] = (bins[bin] ?? 0) + 1;
    total += 1;
  }
  const edge = (from: number, by: 1 | -1): number => {
    let sum = 0;
    for (let at = from; at >= 0 && at < 256; at += by) {
      sum += bins[at] ?? 0;
      if (sum > total * 0.005) return at;
    }
    return from;
  };
  const [black, white] = [edge(0, 1), edge(255, -1)];
  // A picture of one colour has nothing to spread.
  return white - black < 16 ? PLAIN_LEVELS : { black, middle: 1, white };
}
