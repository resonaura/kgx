/* SPDX-License-Identifier: Apache-2.0. */
import type { Rgba } from '../image/png.js';
import {
  OPAQUE,
  VGA_PALETTE,
  ditherTo555,
  ditherToPalette,
  medianCutPalette,
  type Rgb,
} from '../image/quantize.js';

/** Bit depths of BMP icon entries: palette (4, 8), high colour (16), true colour (24, 32). */
export type BmpDepth = 4 | 8 | 16 | 24 | 32;

const rowBytes = (width: number, bits: number) => Math.ceil((width * bits) / 32) * 4;

/**
 * An icon image in the DIB form every Windows version reads: a BITMAPINFOHEADER with double
 * height, an optional palette, the colour bitmap and a 1-bit AND mask, rows bottom to top. 4-bit
 * entries use the VGA palette, 8-bit entries a median-cut palette of the image, 16-bit entries
 * 5-5-5; all three are dithered. 32-bit entries keep alpha (Windows XP and later).
 */
export function encodeIconBmp(image: Rgba, depth: BmpDepth): Uint8Array {
  const { width, height, data } = image;
  const palette: readonly Rgb[] =
    depth === 4 ? VGA_PALETTE : depth === 8 ? medianCutPalette(image, 256) : [];
  const colours = depth <= 8 ? 1 << depth : 0;
  const xorStride = rowBytes(width, depth);
  const andStride = rowBytes(width, 1);
  const headerSize = 40 + colours * 4;
  const out = new Uint8Array(headerSize + xorStride * height + andStride * height);
  const view = new DataView(out.buffer);
  view.setUint32(0, 40, true);
  view.setInt32(4, width, true);
  view.setInt32(8, height * 2, true);
  view.setUint16(12, 1, true);
  view.setUint16(14, depth, true);
  view.setUint32(20, (xorStride + andStride) * height, true);
  view.setUint32(32, colours, true);
  palette.forEach(([r, g, b], i) => out.set([b, g, r, 0], 40 + i * 4));

  const indices = depth <= 8 ? ditherToPalette(image, palette) : undefined;
  const highColour = depth === 16 ? ditherTo555(image) : undefined;
  const xor = headerSize;
  const and = headerSize + xorStride * height;
  for (let y = 0; y < height; y += 1) {
    const row = height - 1 - y;
    for (let x = 0; x < width; x += 1) {
      const p = y * width + x;
      const alpha = data[p * 4 + 3] ?? 0;
      if (alpha < OPAQUE) out[and + row * andStride + (x >> 3)] |= 0x80 >> (x & 7);
      const at = xor + row * xorStride;
      if (depth === 4) out[at + (x >> 1)] |= (indices?.[p] ?? 0) << (x & 1 ? 0 : 4);
      else if (depth === 8) out[at + x] = indices?.[p] ?? 0;
      else if (depth === 16) view.setUint16(at + x * 2, highColour?.[p] ?? 0, true);
      else {
        const transparent = depth === 24 && alpha < OPAQUE;
        const o = at + x * (depth / 8);
        out[o] = transparent ? 0 : (data[p * 4 + 2] ?? 0);
        out[o + 1] = transparent ? 0 : (data[p * 4 + 1] ?? 0);
        out[o + 2] = transparent ? 0 : (data[p * 4] ?? 0);
        if (depth === 32) out[o + 3] = alpha;
      }
    }
  }
  return out;
}

/** Width, height and depth of a DIB icon entry, read from its header. */
export function bmpInfo(bytes: Uint8Array): { width: number; height: number; depth: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    width: view.getInt32(4, true),
    height: Math.abs(view.getInt32(8, true)) / 2,
    depth: view.getUint16(14, true),
  };
}

/** Decodes a DIB icon entry (1, 4, 8, 16, 24 or 32 bits) into RGBA, the mask giving alpha. */
export function decodeIconBmp(bytes: Uint8Array): Rgba {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = view.getUint32(0, true);
  const { width, height, depth } = bmpInfo(bytes);
  if (view.getUint32(16, true) !== 0)
    throw new Error('Compressed BMP icon entries are not supported.');
  const used = view.getUint32(32, true);
  const colours = depth <= 8 ? used || 1 << depth : 0;
  const xorStride = rowBytes(width, depth);
  const andStride = rowBytes(width, 1);
  const xor = headerSize + colours * 4;
  const and = xor + xorStride * height;
  const hasAnd = bytes.length >= and + andStride * height;
  const out = new Uint8Array(width * height * 4);
  let anyAlpha = false;
  for (let y = 0; y < height; y += 1) {
    const at = xor + (height - 1 - y) * xorStride;
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      if (depth <= 8) {
        const bit = x * depth;
        const index =
          ((bytes[at + (bit >> 3)] ?? 0) >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
        const p = headerSize + index * 4;
        out.set([bytes[p + 2] ?? 0, bytes[p + 1] ?? 0, bytes[p] ?? 0, 255], o);
      } else if (depth === 16) {
        const v = view.getUint16(at + x * 2, true);
        const expand = (c: number) => Math.round((c * 255) / 31);
        out.set([expand((v >> 10) & 31), expand((v >> 5) & 31), expand(v & 31), 255], o);
      } else {
        const p = at + x * (depth / 8);
        const alpha = depth === 32 ? (bytes[p + 3] ?? 0) : 255;
        if (depth === 32 && alpha) anyAlpha = true;
        out.set([bytes[p + 2] ?? 0, bytes[p + 1] ?? 0, bytes[p] ?? 0, alpha], o);
      }
    }
  }
  // Without alpha (or a 32-bit entry with an all-zero alpha channel) the AND mask decides.
  if (hasAnd && !(depth === 32 && anyAlpha)) {
    for (let y = 0; y < height; y += 1) {
      const at = and + (height - 1 - y) * andStride;
      for (let x = 0; x < width; x += 1) {
        const masked = ((bytes[at + (x >> 3)] ?? 0) >> (7 - (x & 7))) & 1;
        out[(y * width + x) * 4 + 3] = masked ? 0 : 255;
      }
    }
  }
  return { width, height, data: out };
}
