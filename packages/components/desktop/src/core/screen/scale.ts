/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PixelArea, ScreenPicture } from './port.js';

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

/**
 * A part of a picture in another size: smooth where it is made larger, and the mean of all that a
 * pixel covers where it is made smaller.
 */
export function cutPicture(
  picture: ScreenPicture,
  area: PixelArea,
  width: number,
  height: number,
): ScreenPicture {
  if (
    area.x === 0 &&
    area.y === 0 &&
    [area.width, width].every((one) => one === picture.width) &&
    [area.height, height].every((one) => one === picture.height)
  )
    return picture;
  const out = new Uint8ClampedArray(width * height * 4);
  const [sx, sy] = [area.width / width, area.height / height];
  const [reachX, reachY] = [Math.max(1, Math.round(sx)), Math.max(1, Math.round(sy))];
  if (reachX > 1 || reachY > 1) shrink(picture, area, out, width, height, reachX, reachY);
  else {
    // A row of the picture is spread once, and then goes into all rows that lie by it.
    const spread = rowSpreader(picture, area.x, sx, width);
    const bottom = picture.height - 1;
    for (let y = 0; y < height; y += 1) {
      const fy = area.y + (y + 0.5) * sy - 0.5;
      const y0 = Math.floor(fy);
      const v = fy - y0;
      const top = spread(clamp(y0, 0, bottom));
      const low = spread(clamp(y0 + 1, 0, bottom));
      const from = y * width * 4;
      for (let at = 0; at < width * 4; at += 1) {
        const above = top[at] ?? 0;
        out[from + at] = above + ((low[at] ?? 0) - above) * v;
      }
    }
  }
  return { width, height, pixels: out };
}

/** Gives rows of a picture in another width, and keeps the last two. */
function rowSpreader(
  { pixels, width: wide }: ScreenPicture,
  from: number,
  step: number,
  width: number,
): (row: number) => Float32Array {
  const lefts = new Int32Array(width);
  const rights = new Int32Array(width);
  const parts = new Float32Array(width);
  for (let x = 0; x < width; x += 1) {
    const fx = from + (x + 0.5) * step - 0.5;
    const left = Math.floor(fx);
    lefts[x] = clamp(left, 0, wide - 1) * 4;
    rights[x] = clamp(left + 1, 0, wide - 1) * 4;
    parts[x] = fx - left;
  }
  const kept = [0, 1].map(() => ({ row: -1, line: new Float32Array(width * 4) }));
  return (row) => {
    const there = kept.find((one) => one.row === row);
    if (there) return there.line;
    const free = kept.shift() ?? { row: -1, line: new Float32Array(width * 4) };
    kept.push(free);
    free.row = row;
    const { line } = free;
    const base = row * wide * 4;
    for (let x = 0; x < width; x += 1) {
      const l = base + (lefts[x] ?? 0);
      const r = base + (rights[x] ?? 0);
      const u = parts[x] ?? 0;
      const to = x * 4;
      for (let part = 0; part < 4; part += 1) {
        const near = pixels[l + part] ?? 0;
        line[to + part] = near + ((pixels[r + part] ?? 0) - near) * u;
      }
    }
    return line;
  };
}

function shrink(
  picture: ScreenPicture,
  area: PixelArea,
  out: Uint8ClampedArray,
  width: number,
  height: number,
  reachX: number,
  reachY: number,
): void {
  const { pixels } = picture;
  const [sx, sy] = [area.width / width, area.height / height];
  const [right, bottom] = [picture.width - 1, picture.height - 1];
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.round(area.y + (y + 0.5) * sy - 0.5 - (reachY - 1) / 2);
    const [top, end] = [Math.max(0, y0), Math.min(bottom, y0 + reachY - 1)];
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.round(area.x + (x + 0.5) * sx - 0.5 - (reachX - 1) / 2);
      const [left, last] = [Math.max(0, x0), Math.min(right, x0 + reachX - 1)];
      const n = (end - top + 1) * (last - left + 1);
      if (end < top || last < left) continue;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let py = top; py <= end; py += 1)
        for (let at = (py * picture.width + left) * 4, px = left; px <= last; px += 1, at += 4) {
          r += pixels[at] ?? 0;
          g += pixels[at + 1] ?? 0;
          b += pixels[at + 2] ?? 0;
          a += pixels[at + 3] ?? 0;
        }
      const to = (y * width + x) * 4;
      out[to] = r / n;
      out[to + 1] = g / n;
      out[to + 2] = b / n;
      out[to + 3] = a / n;
    }
  }
}

/** Turns a picture by quarters, clockwise. */
export function turned(picture: ScreenPicture, quarters: number): ScreenPicture {
  const turn = ((quarters % 4) + 4) % 4;
  if (turn === 0) return picture;
  const { width: w, height: h } = picture;
  const [width, height] = turn === 2 ? [w, h] : [h, w];
  // Four parts of a pixel at once.
  const from = new Uint32Array(picture.pixels.slice().buffer);
  const to = new Uint32Array(w * h);
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      const at =
        turn === 1
          ? x * width + (h - 1 - y)
          : turn === 2
            ? (h - 1 - y) * w + (w - 1 - x)
            : (w - 1 - x) * width + y;
      to[at] = from[y * w + x] ?? 0;
    }
  return { width, height, pixels: new Uint8ClampedArray(to.buffer) };
}

/** How narrow the far edge of a desk is in the picture of a camera that looks down on it. */
const FAR = 0.62;
/** The desk is in the lower part of what a camera over it sees. */
const FROM = 0.42;

/** A desk as from above, out of the picture of a camera that stands behind it. */
export function deskOf(picture: ScreenPicture): ScreenPicture {
  const { width, height, pixels } = picture;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    // What is near the camera is far from the person, so that it is turned around too.
    const near = 1 - y / height;
    const wide = FAR + (1 - FAR) * near;
    // Things get smaller with their distance, across and away alike.
    const depth = (near * FAR) / (1 - near * (1 - FAR));
    const sy = Math.min(height - 1, Math.floor((FROM + (1 - FROM) * depth) * height));
    for (let x = 0; x < width; x += 1) {
      const across = 0.5 - (x / width - 0.5) * wide;
      const at = (sy * width + Math.min(width - 1, Math.floor(across * width))) * 4;
      const to = (y * width + x) * 4;
      for (let part = 0; part < 4; part += 1) out[to + part] = pixels[at + part] ?? 0;
    }
  }
  return { width, height, pixels: out };
}
