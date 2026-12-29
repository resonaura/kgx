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
  const { pixels } = picture;
  const out = new Uint8ClampedArray(width * height * 4);
  const [sx, sy] = [area.width / width, area.height / height];
  const columns = Array.from({ length: width }, (_, x) => area.x + (x + 0.5) * sx - 0.5);
  const [reachX, reachY] = [Math.max(1, Math.round(sx)), Math.max(1, Math.round(sy))];
  const shrinks = reachX > 1 || reachY > 1;
  const [right, bottom] = [picture.width - 1, picture.height - 1];
  for (let y = 0; y < height; y += 1) {
    const fy = area.y + (y + 0.5) * sy - 0.5;
    for (let x = 0; x < width; x += 1) {
      const to = (y * width + x) * 4;
      const fx = columns[x] ?? 0;
      if (shrinks) {
        const [x0, y0] = [Math.round(fx - (reachX - 1) / 2), Math.round(fy - (reachY - 1) / 2)];
        let [r, g, b, a, n] = [0, 0, 0, 0, 0];
        for (let py = Math.max(0, y0); py < y0 + reachY && py <= bottom; py += 1)
          for (let px = Math.max(0, x0); px < x0 + reachX && px <= right; px += 1) {
            const at = (py * picture.width + px) * 4;
            r += pixels[at] ?? 0;
            g += pixels[at + 1] ?? 0;
            b += pixels[at + 2] ?? 0;
            a += pixels[at + 3] ?? 0;
            n += 1;
          }
        if (n === 0) continue;
        out[to] = r / n;
        out[to + 1] = g / n;
        out[to + 2] = b / n;
        out[to + 3] = a / n;
        continue;
      }
      const [x0, y0] = [Math.floor(fx), Math.floor(fy)];
      const [u, v] = [fx - x0, fy - y0];
      const [l, t] = [clamp(x0, 0, right), clamp(y0, 0, bottom) * picture.width];
      const [e, d] = [clamp(x0 + 1, 0, right), clamp(y0 + 1, 0, bottom) * picture.width];
      const [lt, rt, lb, rb] = [(t + l) * 4, (t + e) * 4, (d + l) * 4, (d + e) * 4];
      for (let part = 0; part < 4; part += 1) {
        const top = (pixels[lt + part] ?? 0) * (1 - u) + (pixels[rt + part] ?? 0) * u;
        const low = (pixels[lb + part] ?? 0) * (1 - u) + (pixels[rb + part] ?? 0) * u;
        out[to + part] = top * (1 - v) + low * v;
      }
    }
  }
  return { width, height, pixels: out };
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
