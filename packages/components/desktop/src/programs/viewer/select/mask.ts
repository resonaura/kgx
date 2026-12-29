/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupPoint, PixelMask } from '../types.js';

interface Picture {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array | Uint8ClampedArray;
}

/** Fills a closed line of points, 0..1. Where it crosses itself it counts as a hole. */
export function maskOf(points: readonly MarkupPoint[], width: number, height: number): PixelMask {
  const data = new Uint8Array(width * height);
  const line = points.map(({ x, y }) => [x * width, y * height] as const);
  for (let row = 0; row < height; row += 1) {
    const at = row + 0.5;
    const cuts: number[] = [];
    line.forEach(([x1, y1], index) => {
      const [x2, y2] = line[(index + 1) % line.length] ?? [x1, y1];
      if (y1 <= at === y2 <= at) return;
      cuts.push(x1 + ((at - y1) / (y2 - y1)) * (x2 - x1));
    });
    cuts.sort((a, b) => a - b);
    for (let pair = 0; pair + 1 < cuts.length; pair += 2) {
      const from = Math.max(0, Math.round(cuts[pair] ?? 0));
      const to = Math.min(width, Math.round(cuts[pair + 1] ?? 0));
      if (to > from) data.fill(255, row * width + from, row * width + to);
    }
  }
  return { width, height, data };
}

/**
 * Takes what is like the place that was pointed at and touches it. `reach` is how different it may
 * be, 0..1. Pixels just outside are taken in part, so that the edge is soft.
 */
export function floodMask(
  { width, height, pixels }: Picture,
  { x, y }: MarkupPoint,
  reach: number,
): PixelMask {
  const data = new Uint8Array(width * height);
  const column = Math.max(0, Math.min(width - 1, Math.floor(x * width)));
  const line = Math.max(0, Math.min(height - 1, Math.floor(y * height)));
  const start = line * width + column;
  const [r0, g0, b0] = [0, 1, 2].map((ch) => pixels[start * 4 + ch] ?? 0) as [
    number,
    number,
    number,
  ];
  const most = 6 + reach * 436;
  const apart = (at: number): number => {
    const dr = (pixels[at * 4] ?? 0) - r0;
    const dg = (pixels[at * 4 + 1] ?? 0) - g0;
    const db = (pixels[at * 4 + 2] ?? 0) - b0;
    // Green counts most, as it does for the eye.
    return Math.sqrt(dr * dr * 0.9 + dg * dg * 1.4 + db * db * 0.7);
  };
  const waiting = [start];
  data[start] = 255;
  while (waiting.length > 0) {
    const at = waiting.pop() ?? 0;
    const own = at % width;
    const around = [own > 0 ? at - 1 : -1, own < width - 1 ? at + 1 : -1, at - width, at + width];
    for (const next of around) {
      if (next < 0 || next >= data.length || data[next] !== 0) continue;
      const far = apart(next);
      if (far <= most) {
        data[next] = 255;
        waiting.push(next);
      } else if (far < most * 1.25) {
        data[next] = Math.max(1, Math.round((1 - (far - most) / (most * 0.25)) * 200));
      }
    }
  }
  return { width, height, data };
}

export const inverted = ({ width, height, data }: PixelMask): PixelMask => ({
  width,
  height,
  data: data.map((value) => 255 - value),
});

/** What is in one of them or in the other. */
export function joined(a: PixelMask | null, b: PixelMask): PixelMask {
  if (!a) return b;
  return { ...b, data: b.data.map((value, at) => Math.max(value, a.data[at] ?? 0)) };
}

export const isMaskEmpty = ({ data }: PixelMask): boolean => data.every((value) => value < 128);

/** How much of a place is chosen, when the picture is read larger than the mask was made. */
function sample({ width, height, data }: PixelMask, x: number, y: number): number {
  const left = Math.max(0, Math.min(width - 1, Math.floor(x)));
  const top = Math.max(0, Math.min(height - 1, Math.floor(y)));
  const right = Math.min(width - 1, left + 1);
  const bottom = Math.min(height - 1, top + 1);
  const tx = Math.max(0, Math.min(1, x - left));
  const ty = Math.max(0, Math.min(1, y - top));
  const one = (column: number, row: number): number => data[row * width + column] ?? 0;
  const above = one(left, top) * (1 - tx) + one(right, top) * tx;
  const below = one(left, bottom) * (1 - tx) + one(right, bottom) * tx;
  return above * (1 - ty) + below * ty;
}

/** Lets the ground through where the picture is chosen. The pixels are changed in place. */
export function erase(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  mask: PixelMask,
): void {
  const same = mask.width === width && mask.height === height;
  for (let row = 0; row < height; row += 1) {
    const y = ((row + 0.5) * mask.height) / height - 0.5;
    for (let column = 0; column < width; column += 1) {
      const at = row * width + column;
      const gone = same
        ? (mask.data[at] ?? 0)
        : sample(mask, ((column + 0.5) * mask.width) / width - 0.5, y);
      if (gone > 0) pixels[at * 4 + 3] = (pixels[at * 4 + 3] ?? 0) * (1 - gone / 255);
    }
  }
}

/** Whether something lies under a part of the picture that can be seen. */
export function hasHoles(pixels: Uint8Array | Uint8ClampedArray): boolean {
  for (let at = 3; at < pixels.length; at += 4) if ((pixels[at] ?? 255) < 250) return true;
  return false;
}
