/* SPDX-License-Identifier: Apache-2.0. */
import { deflateSync, inflateSync } from 'node:zlib';

/** An image as 8-bit RGBA, straight (not premultiplied) alpha, rows top to bottom. */
export interface Rgba {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);

export function isPng(bytes: Uint8Array): boolean {
  return bytes.length >= 8 && SIGNATURE.every((byte, i) => bytes[i] === byte);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** The PNG filter predictor for `type` from the left (a), up (b) and up-left (c) bytes; -1 if unknown. */
function predict(type: number, a: number, b: number, c: number): number {
  switch (type) {
    case 0:
      return 0;
    case 1:
      return a;
    case 2:
      return b;
    case 3:
      return (a + b) >> 1;
    case 4:
      return paeth(a, b, c);
    default:
      return -1;
  }
}

/** Reverses the per-row filters; `bpp` is bytes per complete pixel (at least 1). */
function unfilter(raw: Uint8Array, height: number, stride: number, bpp: number): Uint8Array {
  const out = new Uint8Array(height * stride);
  for (let y = 0; y < height; y += 1) {
    const type = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    const prev = row - stride;
    for (let x = 0; x < stride; x += 1) {
      const value = raw[src + x] ?? 0;
      const a = x >= bpp ? (out[row + x - bpp] ?? 0) : 0;
      const b = y > 0 ? (out[prev + x] ?? 0) : 0;
      const c = x >= bpp && y > 0 ? (out[prev + x - bpp] ?? 0) : 0;
      const predictor = predict(type ?? -1, a, b, c);
      if (predictor < 0) throw new Error(`PNG row ${y} has unknown filter type ${type}.`);
      out[row + x] = (value + predictor) & 0xff;
    }
  }
  return out;
}

const CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** Decodes a PNG (any colour type and bit depth, not interlaced) into RGBA. */
export function decodePng(bytes: Uint8Array): Rgba {
  if (!isPng(bytes)) throw new Error('Not a PNG file.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0;
  let height = 0;
  let depth = 0;
  let colorType = 0;
  let palette: Uint8Array | undefined;
  let transparency: Uint8Array | undefined;
  const idat: Uint8Array[] = [];
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      depth = data[8] ?? 0;
      colorType = data[9] ?? 0;
      if (data[12] !== 0) throw new Error('Interlaced PNGs are not supported; save without it.');
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') transparency = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const channels = CHANNELS[colorType];
  if (!width || !height || channels === undefined)
    throw new Error('PNG header is missing or invalid.');
  const bitsPerPixel = channels * depth;
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const pixels = unfilter(
    inflateSync(Buffer.concat(idat)),
    height,
    stride,
    Math.max(1, bitsPerPixel >> 3),
  );

  const sample = (row: number, index: number): number => {
    if (depth === 8) return pixels[row + index] ?? 0;
    if (depth === 16) return pixels[row + index * 2] ?? 0;
    const bit = index * depth;
    const value = ((pixels[row + (bit >> 3)] ?? 0) >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
    // Indices stay raw for palettes; grey levels scale up to 0..255.
    return colorType === 3 ? value : Math.round((value * 255) / ((1 << depth) - 1));
  };
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const row = y * stride;
    for (let x = 0; x < width; x += 1) {
      const o = (y * width + x) * 4;
      const s = x * channels;
      if (colorType === 3) {
        const index = sample(row, x);
        out[o] = palette?.[index * 3] ?? 0;
        out[o + 1] = palette?.[index * 3 + 1] ?? 0;
        out[o + 2] = palette?.[index * 3 + 2] ?? 0;
        out[o + 3] = transparency?.[index] ?? 255;
      } else if (colorType === 0 || colorType === 4) {
        const grey = sample(row, s);
        out[o] = out[o + 1] = out[o + 2] = grey;
        out[o + 3] = colorType === 4 ? sample(row, s + 1) : 255;
      } else {
        out[o] = sample(row, s);
        out[o + 1] = sample(row, s + 1);
        out[o + 2] = sample(row, s + 2);
        out[o + 3] = colorType === 6 ? sample(row, s + 3) : 255;
      }
    }
  }
  return { width, height, data: out };
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Encodes RGBA as a PNG, choosing each row's filter by the smallest absolute sum. */
export function encodePng(image: Rgba): Uint8Array {
  const { width, height, data } = image;
  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));
  const candidate = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const row = y * stride;
    let best = 0;
    let bestScore = Infinity;
    for (let type = 0; type <= 4; type += 1) {
      let score = 0;
      for (let x = 0; x < stride; x += 1) {
        const a = x >= 4 ? (data[row + x - 4] ?? 0) : 0;
        const b = y > 0 ? (data[row - stride + x] ?? 0) : 0;
        const c = x >= 4 && y > 0 ? (data[row - stride + x - 4] ?? 0) : 0;
        const predictor = predict(type, a, b, c);
        const value = ((data[row + x] ?? 0) - predictor) & 0xff;
        score += value < 128 ? value : 256 - value;
      }
      if (score < bestScore) {
        bestScore = score;
        best = type;
      }
    }
    raw[y * (stride + 1)] = best;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= 4 ? (data[row + x - 4] ?? 0) : 0;
      const b = y > 0 ? (data[row - stride + x] ?? 0) : 0;
      const c = x >= 4 && y > 0 ? (data[row - stride + x - 4] ?? 0) : 0;
      const predictor = predict(best, a, b, c);
      candidate[x] = ((data[row + x] ?? 0) - predictor) & 0xff;
    }
    raw.set(candidate, y * (stride + 1) + 1);
  }
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}
