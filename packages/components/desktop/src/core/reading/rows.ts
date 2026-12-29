/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Blot, Ink } from './ink.js';
import type { Place } from './port.js';

/** Letters beside each other, and the lines that they stand between. */
export interface RowOfInk extends Place {
  readonly blots: readonly Blot[];
  /** Where the letters stand, and how high a small one is. */
  readonly base: number;
  readonly small: number;
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};
const around = (blots: readonly Place[]): Place => {
  const x = Math.min(...blots.map((one) => one.x));
  const y = Math.min(...blots.map((one) => one.y));
  return {
    x,
    y,
    width: Math.max(...blots.map((one) => one.x + one.width)) - x,
    height: Math.max(...blots.map((one) => one.y + one.height)) - y,
  };
};

const FEWEST = 6;
const canBeLetter =
  ({ width, height }: Ink) =>
  (one: Blot): boolean =>
    one.height >= FEWEST &&
    one.height <= height * 0.7 &&
    one.width <= Math.max(one.height * 6, 12) &&
    one.width < width * 0.9 &&
    one.width * 14 >= one.height &&
    // A frame has next to nothing inside, and a bar is full.
    one.area >= one.width * one.height * 0.06;

/** What two heights have in common. */
function overlap(a: Place, b: Place): number {
  return Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
}

/** The lines of writing: letters of a like size that stand beside each other. */
export function rowsOf(ink: Ink): readonly RowOfInk[] {
  const letters = ink.blots.filter(canBeLetter(ink)).sort((a, b) => a.x - b.x);
  const rows: Blot[][] = [];
  for (const one of letters) {
    let best: Blot[] | undefined;
    let near = Infinity;
    for (const row of rows) {
      // The last ones tell where the line is now, as it may climb.
      const tail = row.slice(-4);
      const place = around(tail);
      const tall = Math.max(one.height, median(tail.map(({ height }) => height)));
      const gap = one.x - (place.x + place.width);
      if (gap > tall * 1.8 || one.height > place.height * 2.6 || place.height > one.height * 4.5)
        continue;
      if (overlap(one, place) < Math.min(one.height, place.height) * 0.5) continue;
      const away = Math.abs(one.y + one.height - (place.y + place.height)) + Math.max(0, gap);
      if (away >= near) continue;
      near = away;
      best = row;
    }
    if (best) best.push(one);
    else rows.push([one]);
  }
  return rows
    .map((row) => finished(row, ink))
    .filter((row): row is RowOfInk => row !== null)
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

/** How high small letters are among these heights: most letters are small ones. */
function smallOf(heights: readonly number[]): number {
  const sorted = [...heights].sort((a, b) => a - b);
  const tall = sorted[Math.floor(sorted.length * 0.9)] ?? 0;
  // Two heaps, or one when all is written in capitals or in small letters alone.
  const low = sorted.filter((one) => one < tall * 0.86 && one > tall * 0.5);
  return low.length >= Math.max(1, sorted.length * 0.18) ? median(low) : tall * 0.73;
}

function finished(row: readonly Blot[], ink: Ink): RowOfInk | null {
  const heights = row.map(({ height }) => height);
  const tall = Math.max(...heights);
  // A lone mark is no writing, unless it is large enough to be a letter.
  if (row.length === 1 && tall < 12) return null;
  const small = smallOf(heights);
  // Commas hang lower and quotes higher than letters stand.
  const base = median(
    row.filter(({ height }) => height >= small * 0.8).map(({ y, height }) => y + height),
  );
  const { x, width } = around(row);
  const [top, bottom] = [base - small * 2.1, base + small * 0.75];
  const known = new Set(row.map(({ id }) => id));
  const marks = ink.blots.filter(
    (one) =>
      !known.has(one.id) &&
      one.height < tall &&
      one.width < small * 2.2 &&
      one.area >= Math.max(2, small * small * 0.012) &&
      one.x + one.width > x - small &&
      one.x < x + width + small &&
      one.y >= top &&
      one.y + one.height <= bottom,
  );
  const blots = [...row, ...marks].sort((a, b) => a.x - b.x);
  return { blots, base, small, ...around(blots) };
}
