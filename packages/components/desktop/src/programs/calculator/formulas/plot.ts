/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Formula } from './work.js';

/** What of the plane is seen. */
export interface View {
  readonly x: number;
  readonly y: number;
  /** How much one point of the screen is. */
  readonly unit: number;
}
export interface Size {
  readonly width: number;
  readonly height: number;
}

export const FIRST_VIEW: View = { x: 0, y: 0, unit: 20 / 440 };

export const toScreen = (view: View, { width, height }: Size, x: number, y: number) => ({
  left: (x - view.x) / view.unit + width / 2,
  top: height / 2 - (y - view.y) / view.unit,
});
export const toPlane = (view: View, { width, height }: Size, left: number, top: number) => ({
  x: view.x + (left - width / 2) * view.unit,
  y: view.y + (height / 2 - top) * view.unit,
});

/** Makes everything larger or smaller, while the place under the pointer stays where it is. */
export function zoom(view: View, size: Size, by: number, left: number, top: number): View {
  const unit = Math.min(1e6, Math.max(1e-9, view.unit * by));
  const at = toPlane(view, size, left, top);
  return {
    unit,
    x: at.x - (left - size.width / 2) * unit,
    y: at.y - (size.height / 2 - top) * unit,
  };
}

/** A round step, so that the lines of the grid are about `wanted` points from each other. */
export function stepOf(unit: number, wanted = 70): number {
  const rough = unit * wanted;
  const ten = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 5].find((one) => one * ten >= rough) ?? 10) * ten;
}

export function ticks(from: number, to: number, step: number): readonly number[] {
  const first = Math.ceil(from / step);
  const last = Math.floor(to / step);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, at) =>
    Number(((first + at) * step).toPrecision(12)),
  );
}

const short = (value: number): string => value.toFixed(1);

/** The path of a function. It is cut where the function has no number, and where it jumps. */
export function pathOf(work: (x: number) => number, view: View, size: Size): string {
  const { width, height } = size;
  const STEP = 1;
  const parts: string[] = [];
  let last: { readonly left: number; readonly top: number } | null = null;
  // Far outside, a line is only as long as it takes to leave the picture.
  const hold = (value: number): number => Math.max(-height, Math.min(2 * height, value));
  const away = (value: number): -1 | 0 | 1 => (value < -height ? -1 : value > 2 * height ? 1 : 0);
  const topOf = (left: number): number =>
    height / 2 - (work(view.x + (left - width / 2) * view.unit) - view.y) / view.unit;
  let pen = false;
  for (let left = -STEP; left <= width + STEP; left += STEP) {
    const top = topOf(left);
    if (!Number.isFinite(top)) {
      last = null;
      pen = false;
      continue;
    }
    let joined = last !== null;
    if (last && Math.abs(top - last.top) > height / 2) {
      const middle = topOf(left - STEP / 2);
      // Between its two sides a steep line has its middle, while a jump has none there.
      joined = middle >= Math.min(top, last.top) && middle <= Math.max(top, last.top);
    }
    if (last && joined && (away(top) === 0 || away(top) !== away(last.top))) {
      if (!pen) parts.push(`M${short(last.left)} ${short(hold(last.top))}`);
      parts.push(`L${short(left)} ${short(hold(top))}`);
      pen = true;
    } else pen = false;
    last = { left, top };
  }
  return parts.join('');
}

/** The path along which a formula is nought, cell by cell. */
export function pathAround(work: Formula, view: View, size: Size): string {
  const CELL = 4;
  const columns = Math.ceil(size.width / CELL);
  const rows = Math.ceil(size.height / CELL);
  const at = { x: 0, y: 0 };
  const read = (row: number): Float64Array => {
    const values = new Float64Array(columns + 1);
    for (let column = 0; column <= columns; column += 1) {
      at.x = view.x + (column * CELL - size.width / 2) * view.unit;
      at.y = view.y + (size.height / 2 - row * CELL) * view.unit;
      values[column] = work(at);
    }
    return values;
  };
  const parts: string[] = [];
  let above = read(0);
  for (let row = 0; row < rows; row += 1) {
    const below = read(row + 1);
    for (let column = 0; column < columns; column += 1) {
      const [a = NaN, b = NaN] = [above[column], above[column + 1]];
      const [d = NaN, c = NaN] = [below[column], below[column + 1]];
      if (!Number.isFinite(a + b + c + d)) continue;
      const [x, y] = [column * CELL, row * CELL];
      const cuts: string[] = [];
      const cross = (one: number, other: number, put: (share: number) => string): void => {
        if (one < 0 !== other < 0) cuts.push(put(one / (one - other)));
      };
      cross(a, b, (share) => `${short(x + share * CELL)} ${short(y)}`);
      cross(b, c, (share) => `${short(x + CELL)} ${short(y + share * CELL)}`);
      cross(d, c, (share) => `${short(x + share * CELL)} ${short(y + CELL)}`);
      cross(a, d, (share) => `${short(x)} ${short(y + share * CELL)}`);
      for (let cut = 0; cut + 1 < cuts.length; cut += 2) {
        parts.push(`M${cuts[cut]}L${cuts[cut + 1]}`);
      }
    }
    above = below;
  }
  return parts.join('');
}
