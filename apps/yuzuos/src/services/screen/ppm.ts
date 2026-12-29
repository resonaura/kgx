/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PixelArea, ScreenPicture } from '@kgx/desktop';

export interface Ppm {
  readonly width: number;
  readonly height: number;
  /** Red, green and blue of each pixel. */
  readonly bytes: Uint8Array;
}

/** Reads a picture of the plainest kind there is: `P6`, its size, 255 and the bytes. */
export function readPpm(data: Uint8Array): Ppm {
  const wrong = (): Error => new Error('The picture of the screen is not readable.');
  const words: string[] = [];
  let at = 0;
  const isSpace = (byte: number | undefined): boolean =>
    byte === 0x20 || byte === 0x0a || byte === 0x0d || byte === 0x09;
  while (words.length < 4 && at < Math.min(data.length, 200)) {
    if (isSpace(data[at])) at += 1;
    else if (data[at] === 0x23) while (at < data.length && data[at] !== 0x0a) at += 1;
    else {
      const from = at;
      while (at < data.length && !isSpace(data[at])) at += 1;
      words.push(String.fromCharCode(...data.subarray(from, at)));
    }
  }
  const [kind, width, height, most] = words;
  const [w, h] = [Number(width), Number(height)];
  if (kind !== 'P6' || most !== '255' || !Number.isInteger(w) || !Number.isInteger(h))
    throw wrong();
  // One space, and the bytes begin.
  const bytes = data.subarray(at + 1);
  if (w <= 0 || h <= 0 || bytes.length < w * h * 3) throw wrong();
  return { width: w, height: h, bytes };
}

/** What the picture, whose corner lies at `left` and `top`, has of an area. */
export function cutPpm(ppm: Ppm, left: number, top: number, area: PixelArea): ScreenPicture {
  const { width, height } = area;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row += 1) {
    const y = area.y + row - top;
    if (y < 0 || y >= ppm.height) continue;
    for (let column = 0; column < width; column += 1) {
      const x = area.x + column - left;
      if (x < 0 || x >= ppm.width) continue;
      const [from, to] = [(y * ppm.width + x) * 3, (row * width + column) * 4];
      for (let part = 0; part < 3; part += 1) pixels[to + part] = ppm.bytes[from + part] ?? 0;
      pixels[to + 3] = 255;
    }
  }
  return { width, height, pixels };
}
