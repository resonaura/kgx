/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { inflate } from './inflate.js';
import { pixelsFor, unpackBits, viewOf, type Frame } from './types.js';

export const isTiff = (bytes: Uint8Array): boolean =>
  (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 42 && bytes[3] === 0) ||
  (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0 && bytes[3] === 42);

const SIZES: Readonly<Record<number, number>> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8 };

function unpackLzw(bytes: Uint8Array, out: Uint8Array): void {
  const before = new Int32Array(4097);
  const own = new Uint8Array(4097);
  const lengths = new Uint16Array(4097);
  for (let code = 0; code < 256; code += 1) {
    before[code] = -1;
    own[code] = code;
    lengths[code] = 1;
  }
  let [next, size, held, bits, last, to] = [258, 9, 0, 0, -1, 0];
  const write = (code: number): number => {
    const length = lengths[code] ?? 0;
    let one = code;
    for (let at = to + length - 1; at >= to; at -= 1) {
      out[at] = own[one] ?? 0;
      one = before[one] ?? -1;
    }
    const first = out[to] ?? 0;
    to += length;
    return first;
  };
  for (const byte of bytes) {
    held = ((held << 8) | byte) & 0xffffff;
    bits += 8;
    if (bits < size) continue;
    bits -= size;
    const code = (held >> bits) & ((1 << size) - 1);
    if (code === 257 || to >= out.length) return;
    if (code === 256) {
      [next, size, last] = [258, 9, -1];
      continue;
    }
    if (last < 0) write(code);
    else {
      const start = to;
      const known = code < next;
      const first = write(known ? code : last);
      if (!known) {
        out[to] = out[start] ?? 0;
        to += 1;
      }
      if (next < 4096) {
        before[next] = last;
        own[next] = first;
        lengths[next] = (lengths[last] ?? 0) + 1;
        next += 1;
      }
    }
    last = code;
    if (next >= 2047) size = 12;
    else if (next >= 1023) size = 11;
    else if (next >= 511) size = 10;
  }
}

/** Every page of a TIFF: scans, and pictures of other programs. */
export async function readTiff(bytes: Uint8Array): Promise<readonly Frame[]> {
  const view = viewOf(bytes);
  const little = bytes[0] === 0x49;
  const frames: Frame[] = [];
  const seen = new Set<number>();
  for (let at = view.getUint32(4, little); at > 0 && !seen.has(at) && frames.length < 200;) {
    seen.add(at);
    const count = view.getUint16(at, little);
    const tags = new Map<number, readonly number[]>();
    for (let index = 0; index < count; index += 1) {
      const entry = at + 2 + index * 12;
      const kind = view.getUint16(entry + 2, little);
      const size = SIZES[kind];
      const length = view.getUint32(entry + 4, little);
      if (size === undefined || length > 1_000_000) continue;
      const from = size * length > 4 ? view.getUint32(entry + 8, little) : entry + 8;
      tags.set(
        view.getUint16(entry, little),
        Array.from({ length }, (_, one) => {
          const place = from + one * size;
          if (size === 1) return bytes[place] ?? 0;
          return size === 2 ? view.getUint16(place, little) : view.getUint32(place, little);
        }),
      );
    }
    frames.push(await pageOf(bytes, tags, little));
    at = view.getUint32(at + 2 + count * 12, little);
  }
  return frames;
}

async function pageOf(
  bytes: Uint8Array,
  tags: ReadonlyMap<number, readonly number[]>,
  little: boolean,
): Promise<Frame> {
  const one = (tag: number, other: number): number => tags.get(tag)?.[0] ?? other;
  const width = one(256, 0);
  const height = one(257, 0);
  const depth = one(258, 1);
  const packing = one(259, 1);
  const meaning = one(262, 1);
  const samples = one(277, 1);
  const apart = one(284, 1) === 2;
  const colors = tags.get(320) ?? [];
  if (![1, 4, 8, 16].includes(depth) || meaning === 6)
    throw new Error('This picture cannot be read.');
  const tiled = tags.has(322);
  const wide = tiled ? one(322, width) : width;
  const high = tiled ? one(323, height) : Math.min(height, one(278, height));
  const places = tags.get(tiled ? 324 : 273) ?? [];
  const sizes = tags.get(tiled ? 325 : 279) ?? [];
  const across = Math.ceil(width / wide);
  const down = Math.ceil(height / high);
  const each = apart ? 1 : samples;
  const line = Math.ceil((wide * each * depth) / 8);
  const values = new Uint8Array(width * height * samples);
  for (const [index, place] of places.entries()) {
    const plane = apart ? Math.floor(index / (across * down)) : 0;
    const block = apart ? index % (across * down) : index;
    const [left, top] = [(block % across) * wide, Math.floor(block / across) * high];
    const part = bytes.subarray(place, place + (sizes[index] ?? 0));
    let data: Uint8Array = new Uint8Array(line * high);
    if (packing === 1) data = part;
    else if (packing === 5) unpackLzw(part, data);
    else if (packing === 32773) unpackBits(part, 0, part.length, data);
    else if (packing === 8 || packing === 32946) data = await inflate(part, 'deflate');
    else throw new Error('This picture cannot be read.');
    const step = depth / 8;
    if (one(317, 1) === 2 && depth >= 8) {
      const view = viewOf(data);
      for (let y = 0; y < high; y += 1)
        for (let x = each; x < wide * each; x += 1) {
          const to = y * line + x * step;
          if (to + step > data.length) break;
          if (step === 1) data[to] = (data[to] ?? 0) + (data[to - each] ?? 0);
          else
            view.setUint16(
              to,
              view.getUint16(to, little) + view.getUint16(to - each * 2, little),
              little,
            );
        }
    }
    for (let y = 0; y < Math.min(high, height - top); y += 1)
      for (let x = 0; x < Math.min(wide, width - left); x += 1)
        for (let ch = 0; ch < each; ch += 1) {
          const from = x * each + ch;
          let value: number;
          if (depth >= 8)
            value = data[y * line + from * step + (depth === 16 && little ? 1 : 0)] ?? 0;
          else {
            const bits = data[y * line + ((from * depth) >> 3)] ?? 0;
            value = (bits >> (8 - depth - ((from * depth) & 7))) & ((1 << depth) - 1);
            if (meaning !== 3) value *= depth === 1 ? 255 : 17;
          }
          values[((top + y) * width + left + x) * samples + (apart ? plane : ch)] = value;
        }
  }
  const pixels = pixelsFor(width, height);
  const inks = meaning === 5 ? 4 : meaning === 2 ? 3 : 1;
  // Without a word about it, one more part of a pixel is how much it covers.
  const cover = samples > inks;
  for (let at = 0; at < width * height; at += 1) {
    const of = (ch: number): number => values[at * samples + ch] ?? 0;
    const to = at * 4;
    if (meaning === 3) {
      const size = 1 << depth;
      for (let ch = 0; ch < 3; ch += 1) pixels[to + ch] = (colors[of(0) + ch * size] ?? 0) >> 8;
    } else if (meaning === 5) {
      const light = 1 - of(3) / 255;
      for (let ch = 0; ch < 3; ch += 1) pixels[to + ch] = (255 - of(ch)) * light;
    } else if (meaning === 2) {
      for (let ch = 0; ch < 3; ch += 1) pixels[to + ch] = of(ch);
    } else pixels.fill(meaning === 0 ? 255 - of(0) : of(0), to, to + 3);
    pixels[to + 3] = cover ? of(inks) : 255;
  }
  return { width, height, pixels };
}
