/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ScreenPicture } from '../screen/port.js';
import type { Place } from './port.js';

/** A picture of one part, from 0 to 255. */
export interface Gray {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}
/** Pixels that hang together. */
export interface Blot extends Place {
  readonly id: number;
  readonly area: number;
}
export interface Ink {
  readonly width: number;
  readonly height: number;
  /** How dark each pixel is against what is around it, from 0 to 255. */
  readonly depth: Uint8Array;
  /** The blot of each pixel, and 0 where there is none. */
  readonly owner: Int32Array;
  readonly blots: readonly Blot[];
}

export function grayOf({ width, height, pixels }: ScreenPicture): Gray {
  const data = new Uint8Array(width * height);
  for (let at = 0; at < data.length; at += 1) {
    const [r = 0, g = 0, b = 0] = [pixels[at * 4], pixels[at * 4 + 1], pixels[at * 4 + 2]];
    data[at] = Math.round(r * 0.299 + g * 0.587 + b * 0.114);
  }
  return { width, height, data };
}

/** Small letters have too few pixels to be told from each other: they are drawn larger. */
export function enlarged({ width, height, data }: Gray, by: number): Gray {
  const [w, h] = [Math.round(width * by), Math.round(height * by)];
  const out = new Uint8Array(w * h);
  const at = (x: number, y: number): number =>
    data[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))] ?? 0;
  for (let y = 0; y < h; y += 1) {
    const fy = (y + 0.5) / by - 0.5;
    const y0 = Math.floor(fy);
    for (let x = 0; x < w; x += 1) {
      const fx = (x + 0.5) / by - 0.5;
      const x0 = Math.floor(fx);
      const [u, v] = [fx - x0, fy - y0];
      const top = at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u;
      const low = at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u;
      out[y * w + x] = Math.round(top * (1 - v) + low * v);
    }
  }
  return { width: w, height: h, data: out };
}

/** Less than this is a shadow or noise. */
const FAINT = 22;

/**
 * What stands out from its surroundings: darker than them, or lighter. Light falls on a sheet
 * unevenly, so that one threshold for all of the picture would not do.
 */
export function inkOf(gray: Gray, light: boolean): Ink {
  const { width, height, data } = gray;
  const sums = new Float64Array((width + 1) * (height + 1));
  const squares = new Float64Array(sums.length);
  for (let y = 0; y < height; y += 1) {
    let [row, square] = [0, 0];
    for (let x = 0; x < width; x += 1) {
      const value = data[y * width + x] ?? 0;
      row += value;
      square += value * value;
      const at = (y + 1) * (width + 1) + x + 1;
      sums[at] = (sums[at - width - 1] ?? 0) + row;
      squares[at] = (squares[at - width - 1] ?? 0) + square;
    }
  }
  const reach = Math.max(12, Math.round(Math.min(width, height, 1200) / 24));
  const depth = new Uint8Array(width * height);
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const [top, bottom] = [Math.max(0, y - reach), Math.min(height, y + reach + 1)];
    for (let x = 0; x < width; x += 1) {
      const [left, right] = [Math.max(0, x - reach), Math.min(width, x + reach + 1)];
      const n = (right - left) * (bottom - top);
      const over = (of: Float64Array): number =>
        (of[bottom * (width + 1) + right] ?? 0) -
        (of[top * (width + 1) + right] ?? 0) -
        (of[bottom * (width + 1) + left] ?? 0) +
        (of[top * (width + 1) + left] ?? 0);
      const mean = over(sums) / n;
      const spread = Math.sqrt(Math.max(0, over(squares) / n - mean * mean));
      const value = data[y * width + x] ?? 0;
      const away = light ? value - mean : mean - value;
      // Beside many letters the mean itself is half way to them.
      const enough = Math.max(FAINT, spread * 0.35);
      const at = y * width + x;
      depth[at] = Math.max(0, Math.min(255, Math.round((away / Math.max(FAINT, spread)) * 110)));
      if (away > enough) mask[at] = 1;
    }
  }
  return { width, height, depth, ...blotsOf(mask, width, height) };
}

function blotsOf(
  mask: Uint8Array,
  width: number,
  height: number,
): { readonly owner: Int32Array; readonly blots: readonly Blot[] } {
  const owner = new Int32Array(mask.length);
  const blots: Blot[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] !== 1 || owner[start] !== 0) continue;
    const id = blots.length + 1;
    let [left, right, top, bottom, area] = [width, 0, height, 0, 0];
    owner[start] = id;
    stack.push(start);
    for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
      const x = at % width;
      const y = (at - x) / width;
      area += 1;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      for (let dy = -1; dy <= 1; dy += 1)
        for (let dx = -1; dx <= 1; dx += 1) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (mask[next] !== 1 || owner[next] !== 0) continue;
          owner[next] = id;
          stack.push(next);
        }
    }
    blots.push({ id, x: left, y: top, width: right - left + 1, height: bottom - top + 1, area });
  }
  return { owner, blots };
}
