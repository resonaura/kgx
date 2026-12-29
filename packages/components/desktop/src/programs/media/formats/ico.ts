/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isPng, pixelsFor, pngFrame, viewOf, type Frame } from './types.js';

/** A bitmap without the head of its file, with a mask of one bit under it, as icons have them. */
function bitmapFrame(bytes: Uint8Array): Frame {
  const view = viewOf(bytes);
  const head = view.getUint32(0, true);
  const width = view.getInt32(4, true);
  const height = Math.abs(view.getInt32(8, true)) / 2;
  const depth = view.getUint16(14, true);
  const packing = view.getUint32(16, true);
  if (![1, 4, 8, 16, 24, 32].includes(depth) || (packing !== 0 && packing !== 3))
    throw new Error('This picture cannot be read.');
  const colors = depth > 8 ? 0 : view.getUint32(32, true) || 1 << depth;
  const start = head + colors * 4 + (packing === 3 && head === 40 ? 12 : 0);
  const stride = Math.ceil((width * depth) / 32) * 4;
  const maskStride = Math.ceil(width / 32) * 4;
  const mask = start + stride * height;
  const pixels = pixelsFor(width, height);
  let seen = false;
  for (let y = 0; y < height; y += 1) {
    const row = start + (height - 1 - y) * stride;
    const cover = mask + (height - 1 - y) * maskStride;
    for (let x = 0; x < width; x += 1) {
      const to = (y * width + x) * 4;
      const gone = ((bytes[cover + (x >> 3)] ?? 0) >> (7 - (x & 7))) & 1;
      let from: number;
      if (depth <= 8) {
        const shift = 8 - depth - ((x * depth) & 7);
        const color = ((bytes[row + ((x * depth) >> 3)] ?? 0) >> shift) & ((1 << depth) - 1);
        from = head + color * 4;
      } else from = row + x * (depth >> 3);
      if (depth === 16) {
        const value = (bytes[from] ?? 0) | ((bytes[from + 1] ?? 0) << 8);
        pixels[to] = ((value >> 10) & 31) * 8.226;
        pixels[to + 1] = ((value >> 5) & 31) * 8.226;
        pixels[to + 2] = (value & 31) * 8.226;
      } else {
        pixels[to] = bytes[from + 2] ?? 0;
        pixels[to + 1] = bytes[from + 1] ?? 0;
        pixels[to + 2] = bytes[from] ?? 0;
      }
      pixels[to + 3] = depth === 32 ? (bytes[from + 3] ?? 0) : gone ? 0 : 255;
      if (depth === 32 && pixels[to + 3] !== 0) seen = true;
    }
  }
  // Old ones have four bytes for a pixel and nothing in the last: the mask counts there.
  if (depth === 32 && !seen) {
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1) {
        const bits = bytes[mask + (height - 1 - y) * maskStride + (x >> 3)] ?? 0;
        pixels[(y * width + x) * 4 + 3] = (bits >> (7 - (x & 7))) & 1 ? 0 : 255;
      }
  }
  return { width, height, pixels };
}

export const isIco = (bytes: Uint8Array): boolean =>
  bytes.length > 22 &&
  bytes[0] === 0 &&
  bytes[1] === 0 &&
  (bytes[2] === 1 || bytes[2] === 2) &&
  bytes[3] === 0 &&
  (bytes[4] ?? 0) + (bytes[5] ?? 0) > 0;

/** Icons and pointers of Windows. */
export function readIco(bytes: Uint8Array): readonly Frame[] {
  const view = viewOf(bytes);
  return Array.from({ length: view.getUint16(4, true) }, (_, index) => {
    const entry = 6 + index * 16;
    const size = view.getUint32(entry + 8, true);
    const at = view.getUint32(entry + 12, true);
    const part = bytes.subarray(at, at + size);
    return isPng(part) ? pngFrame(part) : bitmapFrame(part);
  });
}
