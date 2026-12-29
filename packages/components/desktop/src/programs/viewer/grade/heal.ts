/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupPoint, RetouchStroke } from '../types.js';

type Pixels = Uint8Array | Uint8ClampedArray;

interface Patch {
  readonly left: number;
  readonly top: number;
  readonly wide: number;
  readonly high: number;
  /** 0 to 1 for every pixel of the patch: how much of it is painted over. */
  readonly cover: Float32Array;
}

/** What a stroke covers. Its edge is soft over a fifth of its width. */
function patchOf(points: readonly MarkupPoint[], radius: number, w: number, h: number): Patch {
  const reach = Math.max(1.5, radius * w);
  const xs = points.map(({ x }) => x * w);
  const ys = points.map(({ y }) => y * h);
  const left = Math.max(0, Math.floor(Math.min(...xs) - reach - 1));
  const top = Math.max(0, Math.floor(Math.min(...ys) - reach - 1));
  const wide = Math.max(0, Math.min(w, Math.ceil(Math.max(...xs) + reach + 1)) - left);
  const high = Math.max(0, Math.min(h, Math.ceil(Math.max(...ys) + reach + 1)) - top);
  const cover = new Float32Array(wide * high);
  const soft = Math.max(1, reach * 0.2);
  xs.forEach((x1, index) => {
    const y1 = ys[index] ?? 0;
    const x2 = xs[index + 1] ?? x1;
    const y2 = ys[index + 1] ?? y1;
    const [dx, dy] = [x2 - x1, y2 - y1];
    const long = dx * dx + dy * dy;
    const fromY = Math.max(0, Math.floor(Math.min(y1, y2) - reach - top));
    const toY = Math.min(high, Math.ceil(Math.max(y1, y2) + reach - top) + 1);
    const fromX = Math.max(0, Math.floor(Math.min(x1, x2) - reach - left));
    const toX = Math.min(wide, Math.ceil(Math.max(x1, x2) + reach - left) + 1);
    for (let row = fromY; row < toY; row += 1)
      for (let column = fromX; column < toX; column += 1) {
        const [px, py] = [column + left + 0.5 - x1, row + top + 0.5 - y1];
        const t = long === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / long));
        const away = Math.hypot(px - dx * t, py - dy * t);
        const own = Math.max(0, Math.min(1, (reach - away) / soft));
        const at = row * wide + column;
        if (own > (cover[at] ?? 0)) cover[at] = own;
      }
  });
  return { left, top, wide, high, cover };
}

/** Pixels around the patch and just inside of its edge, that a good copy agrees with. */
function rimOf({ left, top, wide, high, cover }: Patch, w: number, h: number): readonly number[] {
  const rim: number[] = [];
  const margin = Math.max(2, Math.round(Math.max(wide, high) * 0.12));
  const step = Math.max(1, Math.floor(Math.max(wide, high) / 48));
  for (let row = -margin; row < high + margin; row += step)
    for (let column = -margin; column < wide + margin; column += step) {
      const [x, y] = [column + left, row + top];
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const inside = row >= 0 && row < high && column >= 0 && column < wide;
      if (!inside || (cover[row * wide + column] ?? 0) === 0) rim.push(x, y);
    }
  return rim;
}

/** Where the likest place near a stroke is, as a step in parts of the width and the height. */
export function sourceFor(
  pixels: Pixels,
  w: number,
  h: number,
  points: readonly MarkupPoint[],
  radius: number,
): MarkupPoint {
  const patch = patchOf(points, radius, w, h);
  const rim = rimOf(patch, w, h);
  const size = Math.max(patch.wide, patch.high, 4);
  let best = { x: 0, y: 0 };
  let least = Infinity;
  for (const far of [1.05, 1.4, 1.9, 2.6])
    for (let turn = 0; turn < 24; turn += 1) {
      const angle = (turn * Math.PI) / 12;
      const dx = Math.round(Math.cos(angle) * size * far);
      const dy = Math.round(Math.sin(angle) * size * far);
      if (
        patch.left + dx < 0 ||
        patch.top + dy < 0 ||
        patch.left + patch.wide + dx > w ||
        patch.top + patch.high + dy > h
      )
        continue;
      let apart = 0;
      let count = 0;
      for (let at = 0; at < rim.length; at += 2) {
        const [x, y] = [rim[at] ?? 0, rim[at + 1] ?? 0];
        const [fx, fy] = [x + dx, y + dy];
        if (fx < 0 || fy < 0 || fx >= w || fy >= h) continue;
        const [one, two] = [(y * w + x) * 4, (fy * w + fx) * 4];
        for (let channel = 0; channel < 3; channel += 1) {
          const by = (pixels[one + channel] ?? 0) - (pixels[two + channel] ?? 0);
          apart += by * by;
        }
        count += 1;
      }
      // Of two that are alike the closer one is taken.
      const score = count === 0 ? Infinity : (apart / count) * (1 + far * 0.04);
      if (score < least) {
        least = score;
        best = { x: dx / w, y: dy / h };
      }
    }
  return best;
}

const GRID = 40;

/**
 * Copies the place that a stroke took and bends its colours so that they meet those around it. The
 * bend is found on a small grid, because it is smooth, and so costs the same for a large picture.
 */
function healInto(pixels: Uint8ClampedArray, w: number, h: number, stroke: RetouchStroke): void {
  const patch = patchOf(stroke.points, stroke.radius, w, h);
  const { left, top, wide, high, cover } = patch;
  if (wide === 0 || high === 0) return;
  const [dx, dy] = [Math.round(stroke.from.x * w), Math.round(stroke.from.y * h)];
  const from = (x: number, y: number): number =>
    (Math.max(0, Math.min(h - 1, y + dy)) * w + Math.max(0, Math.min(w - 1, x + dx))) * 4;
  const across = Math.max(2, Math.min(GRID, wide));
  const down = Math.max(2, Math.min(GRID, high));
  const bend = new Float32Array(across * down * 3);
  const free = new Uint8Array(across * down);
  for (let row = 0; row < down; row += 1)
    for (let column = 0; column < across; column += 1) {
      const px = Math.min(wide - 1, Math.round((column / (across - 1)) * (wide - 1)));
      const py = Math.min(high - 1, Math.round((row / (down - 1)) * (high - 1)));
      const at = row * across + column;
      const edge = row === 0 || column === 0 || row === down - 1 || column === across - 1;
      if ((cover[py * wide + px] ?? 0) > 0 && !edge) {
        free[at] = 1;
        continue;
      }
      const own = ((py + top) * w + px + left) * 4;
      const other = from(px + left, py + top);
      for (let channel = 0; channel < 3; channel += 1)
        bend[at * 3 + channel] = (pixels[own + channel] ?? 0) - (pixels[other + channel] ?? 0);
    }
  for (let round = 0; round < 160; round += 1)
    for (let at = 0; at < free.length; at += 1) {
      if (free[at] === 0) continue;
      for (let channel = 0; channel < 3; channel += 1) {
        const one = (place: number): number => bend[place * 3 + channel] ?? 0;
        const mean = (one(at - 1) + one(at + 1) + one(at - across) + one(at + across)) / 4;
        // Goes further than the mean, and comes to rest sooner.
        bend[at * 3 + channel] = one(at) + (mean - one(at)) * 1.7;
      }
    }
  const copy = pixels.slice();
  for (let row = 0; row < high; row += 1) {
    const gy = (row / Math.max(1, high - 1)) * (down - 1);
    const y0 = Math.min(down - 2, Math.floor(gy));
    const ty = gy - y0;
    for (let column = 0; column < wide; column += 1) {
      const own = cover[row * wide + column] ?? 0;
      if (own === 0) continue;
      const gx = (column / Math.max(1, wide - 1)) * (across - 1);
      const x0 = Math.min(across - 2, Math.floor(gx));
      const tx = gx - x0;
      const to = ((row + top) * w + column + left) * 4;
      const other = from(column + left, row + top);
      for (let channel = 0; channel < 3; channel += 1) {
        const one = (gridX: number, gridY: number): number =>
          bend[(gridY * across + gridX) * 3 + channel] ?? 0;
        const by =
          (one(x0, y0) * (1 - tx) + one(x0 + 1, y0) * tx) * (1 - ty) +
          (one(x0, y0 + 1) * (1 - tx) + one(x0 + 1, y0 + 1) * tx) * ty;
        const next = (copy[other + channel] ?? 0) + by;
        const now = copy[to + channel] ?? 0;
        pixels[to + channel] = now + (next - now) * own;
      }
    }
  }
}

interface Healed {
  readonly strokes: readonly RetouchStroke[];
  readonly pixels: Uint8ClampedArray;
}
/** The last result of each picture. A slider that moves does not paint everything again. */
const healed = new WeakMap<object, Healed>();

/** The picture without what was brushed away. */
export function withoutSpots(
  input: Pixels,
  width: number,
  height: number,
  strokes: readonly RetouchStroke[],
): Pixels {
  if (strokes.length === 0) return input;
  const last = healed.get(input);
  const goesOn =
    last !== undefined &&
    last.strokes.length <= strokes.length &&
    last.strokes.every((stroke, index) => stroke === strokes[index]);
  if (goesOn && last.strokes.length === strokes.length) return last.pixels;
  const pixels = new Uint8ClampedArray(goesOn ? last.pixels : input);
  for (const stroke of strokes.slice(goesOn ? last.strokes.length : 0))
    healInto(pixels, width, height, stroke);
  healed.set(input, { strokes, pixels });
  return pixels;
}
