/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Place } from './port.js';

export const COLUMNS = 10;
export const ROWS = 14;

/** What a sign looks like, whatever its size: its picture, and how it stands on the line. */
export interface Shape {
  /** From 0 to 1, row by row. */
  readonly cells: Float32Array;
  /** All in heights of a small letter: how far its edges are above the base line, and its width. */
  readonly top: number;
  readonly bottom: number;
  readonly wide: number;
}

/** Takes away how thick the strokes are: what counts is where they are, and not how much there is. */
function even(cells: Float32Array): void {
  let [sum, squares] = [0, 0];
  for (const cell of cells) sum += cell;
  const mean = sum / cells.length;
  for (const cell of cells) squares += (cell - mean) ** 2;
  // A full bar or a dot has no form of its own.
  const spread = Math.max(0.24, Math.sqrt(squares / cells.length));
  for (let at = 0; at < cells.length; at += 1)
    cells[at] = (((cells[at] ?? 0) - mean) / spread) * 0.36;
}

/** Makes a picture of `COLUMNS` by `ROWS` of a place; the darkest there is 1. */
export function shapeOf(
  depth: (x: number, y: number) => number,
  { x, y, width, height }: Place,
  base: number,
  small: number,
): Shape {
  const cells = new Float32Array(COLUMNS * ROWS);
  let most = 1;
  for (let row = 0; row < height; row += 1)
    for (let column = 0; column < width; column += 1)
      most = Math.max(most, depth(x + column, y + row));
  const full = most * 0.8;
  for (let row = 0; row < ROWS; row += 1) {
    const [y0, y1] = [(row * height) / ROWS, ((row + 1) * height) / ROWS];
    for (let column = 0; column < COLUMNS; column += 1) {
      const [x0, x1] = [(column * width) / COLUMNS, ((column + 1) * width) / COLUMNS];
      let [sum, weight] = [0, 0];
      for (let py = Math.floor(y0); py < y1; py += 1) {
        const share = Math.min(y1, py + 1) - Math.max(y0, py);
        for (let px = Math.floor(x0); px < x1; px += 1) {
          const part = share * (Math.min(x1, px + 1) - Math.max(x0, px));
          sum += Math.min(1, depth(x + px, y + py) / full) * part;
          weight += part;
        }
      }
      cells[row * COLUMNS + column] = weight > 0 ? sum / weight : 0;
    }
  }
  even(cells);
  return {
    cells,
    top: (base - y) / small,
    bottom: (base - y - height) / small,
    wide: width / small,
  };
}

/** How unlike two shapes are. Stops as soon as it is more than `most`. */
export function unlike(a: Shape, b: Shape, most: number): number {
  const [top, bottom, wide] = [a.top - b.top, a.bottom - b.bottom, a.wide - b.wide];
  const tall = Math.max(0.3, (b.top - b.bottom + a.top - a.bottom) / 2);
  let sum =
    top * top * 0.16 + bottom * bottom * 0.2 + ((wide * wide) / Math.max(0.35, b.wide)) * 0.1;
  sum += ((a.top - a.bottom) / tall - (b.top - b.bottom) / tall) ** 2 * 0.05;
  if (sum >= most) return sum;
  const limit = (most - sum) * a.cells.length;
  let away = 0;
  for (let at = 0; at < a.cells.length; at += 1) {
    const by = (a.cells[at] ?? 0) - (b.cells[at] ?? 0);
    away += by * by;
    if (away > limit) return Infinity;
  }
  return sum + away / a.cells.length;
}
