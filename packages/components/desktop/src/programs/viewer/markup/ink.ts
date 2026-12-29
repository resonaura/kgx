/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupPoint } from '../pdf/types.js';

export interface FoundInk {
  /** Closed outlines around the ink. What an even number of them surrounds is empty. */
  readonly outlines: readonly (readonly MarkupPoint[])[];
  /** The width of the ink by its height. */
  readonly aspect: number;
}

/** Ink is this much darker than the paper around it. */
const DARKER = 0.8;

/** Where there is ink: what is darker than its surroundings, so that a shadow is still paper. */
function inkMask(pixels: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const light = new Float32Array(width * height);
  // Sums of everything above and to the left give the mean of any box at once.
  const sums = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      const value =
        (pixels[at] ?? 0) * 0.299 + (pixels[at + 1] ?? 0) * 0.587 + (pixels[at + 2] ?? 0) * 0.114;
      light[y * width + x] = value;
      row += value;
      sums[(y + 1) * (width + 1) + x + 1] = (sums[y * (width + 1) + x + 1] ?? 0) + row;
    }
  }
  const sum = (x: number, y: number): number => sums[y * (width + 1) + x] ?? 0;
  const reach = Math.max(4, Math.round(Math.min(width, height) / 12));
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const [left, top] = [Math.max(0, x - reach), Math.max(0, y - reach)];
      const [right, low] = [Math.min(width, x + reach + 1), Math.min(height, y + reach + 1)];
      const total = sum(right, low) - sum(left, low) - sum(right, top) + sum(left, top);
      const mean = total / ((right - left) * (low - top));
      if (mean > 40 && (light[y * width + x] ?? 0) < mean * DARKER) mask[y * width + x] = 1;
    }
  return mask;
}

/** Takes away dots, and what goes over the edge: fingers, the side of the paper, the table. */
function cleaned(mask: Uint8Array, width: number, height: number): void {
  const least = Math.max(6, (width * height) / 12_000);
  const seen = new Uint8Array(mask.length);
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || seen[start]) continue;
    const part = [start];
    seen[start] = 1;
    let edge = false;
    for (let next = 0; next < part.length; next += 1) {
      const at = part[next] ?? 0;
      const [x, y] = [at % width, Math.floor(at / width)];
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) edge = true;
      for (let dy = -1; dy <= 1; dy += 1)
        for (let dx = -1; dx <= 1; dx += 1) {
          const [nx, ny] = [x + dx, y + dy];
          const to = ny * width + nx;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height || !mask[to] || seen[to]) continue;
          seen[to] = 1;
          part.push(to);
        }
    }
    if (edge || part.length < least) for (const at of part) mask[at] = 0;
  }
}

/** The way around every piece of ink and every hole in it, along the sides of the pixels. */
function loopsOf(mask: Uint8Array, width: number, height: number): MarkupPoint[][] {
  const wide = width + 1;
  const ways = new Map<number, number[]>();
  const add = (from: number, to: number): void => {
    const known = ways.get(from);
    if (known) known.push(to);
    else ways.set(from, [to]);
  };
  const ink = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x] === 1;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      if (!ink(x, y)) continue;
      const at = y * wide + x;
      if (!ink(x, y - 1)) add(at, at + 1);
      if (!ink(x + 1, y)) add(at + 1, at + 1 + wide);
      if (!ink(x, y + 1)) add(at + 1 + wide, at + wide);
      if (!ink(x - 1, y)) add(at + wide, at);
    }
  const loops: MarkupPoint[][] = [];
  for (const start of ways.keys()) {
    for (let next = ways.get(start)?.pop(); next !== undefined; next = ways.get(start)?.pop()) {
      const loop = [start];
      let at: number | undefined = next;
      while (at !== undefined && at !== start) {
        loop.push(at);
        at = ways.get(at)?.pop();
      }
      loops.push(loop.map((one) => ({ x: one % wide, y: Math.floor(one / wide) })));
    }
  }
  return loops;
}

/** The same way with only the points that matter, none further than `near` from what it was. */
function simpler(points: readonly MarkupPoint[], near: number): MarkupPoint[] {
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const parts: [number, number][] = [[0, points.length - 1]];
  for (let part = parts.pop(); part; part = parts.pop()) {
    const [from, to] = part;
    const [a, b] = [points[from], points[to]];
    if (!a || !b) continue;
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    let [far, at] = [near, -1];
    for (let one = from + 1; one < to; one += 1) {
      const point = points[one];
      if (!point) continue;
      const away =
        long === 0
          ? Math.hypot(point.x - a.x, point.y - a.y)
          : Math.abs((b.x - a.x) * (a.y - point.y) - (a.x - point.x) * (b.y - a.y)) / long;
      if (away > far) [far, at] = [away, one];
    }
    if (at < 0) continue;
    keep[at] = 1;
    parts.push([from, at], [at, to]);
  }
  return points.filter((_, at) => keep[at] === 1);
}

/** Finds what is written on a sheet of paper in a picture of it. */
export function findInk(pixels: Uint8ClampedArray, width: number, height: number): FoundInk | null {
  const mask = inkMask(pixels, width, height);
  cleaned(mask, width, height);
  const loops = loopsOf(mask, width, height)
    .map((loop) => simpler(loop, 1.1))
    .filter(({ length }) => length > 2);
  let [left, top, right, low] = [width, height, 0, 0];
  for (const loop of loops)
    for (const { x, y } of loop) {
      [left, right] = [Math.min(left, x), Math.max(right, x)];
      [top, low] = [Math.min(top, y), Math.max(low, y)];
    }
  if (right - left < 12 || low - top < 4) return null;
  const [wide, high] = [right - left, low - top];
  return {
    outlines: loops.map((loop) =>
      loop.map(({ x, y }) => ({ x: (x - left) / wide, y: (y - top) / high })),
    ),
    aspect: wide / high,
  };
}
