/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupPoint, PixelMask } from '../types.js';

/** A line around everything that is chosen: pairs of points, 0..1, one after the other. */
export type MaskOutline = readonly (readonly [MarkupPoint, MarkupPoint])[];

/** The sides between pixels that are chosen and those that are not, joined where they go on. */
export function outlineOf({ width, height, data }: PixelMask): MaskOutline {
  const on = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < width && y < height && (data[y * width + x] ?? 0) >= 128;
  const out: (readonly [MarkupPoint, MarkupPoint])[] = [];
  for (let y = 0; y <= height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const start = x;
      const above = on(x, y - 1);
      if (above === on(x, y)) continue;
      while (x + 1 < width && on(x + 1, y - 1) === above && on(x + 1, y) !== above) x += 1;
      out.push([
        { x: start / width, y: y / height },
        { x: (x + 1) / width, y: y / height },
      ]);
    }
  }
  for (let x = 0; x <= width; x += 1) {
    for (let y = 0; y < height; y += 1) {
      const start = y;
      const before = on(x - 1, y);
      if (before === on(x, y)) continue;
      while (y + 1 < height && on(x - 1, y + 1) === before && on(x, y + 1) !== before) y += 1;
      out.push([
        { x: x / width, y: start / height },
        { x: x / width, y: (y + 1) / height },
      ]);
    }
  }
  return out;
}

/** The smallest frame around what is chosen, 0..1. */
export function frameOf({ width, height, data }: PixelMask) {
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let at = 0; at < data.length; at += 1) {
    if ((data[at] ?? 0) < 128) continue;
    const x = at % width;
    const y = Math.floor(at / width);
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
  }
  if (right <= left) return null;
  return {
    x: left / width,
    y: top / height,
    width: (right - left) / width,
    height: (bottom - top) / height,
  };
}
