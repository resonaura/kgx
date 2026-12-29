/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { pixelsFor, unpackBits, viewOf, wordAt, type Frame } from './types.js';

export const isQoi = (bytes: Uint8Array): boolean => wordAt(bytes, 0) === 'qoif';

export function readQoi(bytes: Uint8Array): readonly Frame[] {
  const view = viewOf(bytes);
  const width = view.getUint32(4);
  const height = view.getUint32(8);
  const pixels = pixelsFor(width, height);
  const known = new Uint8Array(64 * 4);
  let [r, g, b, a, run] = [0, 0, 0, 255, 0];
  let at = 14;
  const next = (): number => bytes[at++] ?? 0;
  for (let to = 0; to < pixels.length; to += 4) {
    if (run > 0) run -= 1;
    else {
      const tag = next();
      if (tag === 254) [r, g, b] = [next(), next(), next()];
      else if (tag === 255) [r, g, b, a] = [next(), next(), next(), next()];
      else if (tag >> 6 === 0) {
        [r, g, b, a] = [0, 1, 2, 3].map((ch) => known[tag * 4 + ch] ?? 0) as [
          number,
          number,
          number,
          number,
        ];
      } else if (tag >> 6 === 1) {
        r = (r + ((tag >> 4) & 3) - 2) & 255;
        g = (g + ((tag >> 2) & 3) - 2) & 255;
        b = (b + (tag & 3) - 2) & 255;
      } else if (tag >> 6 === 2) {
        const by = (tag & 63) - 32;
        const rest = next();
        r = (r + by - 8 + (rest >> 4)) & 255;
        g = (g + by) & 255;
        b = (b + by - 8 + (rest & 15)) & 255;
      } else run = tag & 63;
      known.set([r, g, b, a], ((r * 3 + g * 5 + b * 7 + a * 11) % 64) * 4);
    }
    pixels.set([r, g, b, a], to);
  }
  return [{ width, height, pixels }];
}

export const isPnm = (bytes: Uint8Array): boolean =>
  /^P[1-6]\s/.test(wordAt(bytes, 0, 3)) || wordAt(bytes, 0, 3) === 'P7\n';

/** The plain formats of Unix: PBM, PGM, PPM and PAM. */
export function readPnm(bytes: Uint8Array): readonly Frame[] {
  const kind = bytes[1]! - 48;
  let at = 2;
  const word = (): string => {
    for (;;) {
      while (at < bytes.length && (bytes[at] ?? 0) <= 32) at += 1;
      if (bytes[at] !== 35) break;
      while (at < bytes.length && bytes[at] !== 10) at += 1;
    }
    const start = at;
    while (at < bytes.length && (bytes[at] ?? 0) > 32) at += 1;
    return wordAt(bytes, start, at - start);
  };
  let [width, height, most, depth] = [0, 0, 1, kind === 3 || kind === 6 ? 3 : 1];
  if (kind === 7) {
    for (let name = word(); name !== 'ENDHDR' && name !== ''; name = word()) {
      const value = word();
      if (name === 'WIDTH') width = Number(value);
      else if (name === 'HEIGHT') height = Number(value);
      else if (name === 'MAXVAL') most = Number(value);
      else if (name === 'DEPTH') depth = Number(value);
    }
  } else {
    width = Number(word());
    height = Number(word());
    if (kind !== 1 && kind !== 4) most = Number(word());
  }
  at += 1;
  const written = kind <= 3;
  const wide = most > 255 ? 2 : 1;
  const pixels = pixelsFor(width, height);
  const value = (): number => {
    if (written) return (Number(word()) * 255) / most;
    const own = wide === 2 ? (bytes[at] ?? 0) * 256 + (bytes[at + 1] ?? 0) : (bytes[at] ?? 0);
    at += wide;
    return (own * 255) / most;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const to = (y * width + x) * 4;
      if (kind === 4) {
        const bit = ((bytes[at + (x >> 3)] ?? 0) >> (7 - (x & 7))) & 1;
        pixels.fill(bit ? 0 : 255, to, to + 3);
        pixels[to + 3] = 255;
        continue;
      }
      const parts = Array.from({ length: depth }, value);
      const gray = depth < 3;
      const first = kind === 1 ? 255 - (parts[0] ?? 0) : (parts[0] ?? 0);
      pixels[to] = first;
      pixels[to + 1] = gray ? first : (parts[1] ?? 0);
      pixels[to + 2] = gray ? first : (parts[2] ?? 0);
      pixels[to + 3] = depth === 2 ? (parts[1] ?? 0) : depth === 4 ? (parts[3] ?? 0) : 255;
    }
    if (kind === 4) at += Math.ceil(width / 8);
  }
  return [{ width, height, pixels }];
}

/** Targa has no word at its start, so its name tells. */
export function readTga(bytes: Uint8Array): readonly Frame[] {
  const view = viewOf(bytes);
  const [note, , kind] = [bytes[0] ?? 0, 0, bytes[2] ?? 0];
  const colors = bytes[1] === 1 ? view.getUint16(5, true) : 0;
  const colorDepth = bytes[7] ?? 0;
  const width = view.getUint16(12, true);
  const height = view.getUint16(14, true);
  const depth = bytes[16] ?? 0;
  const flags = bytes[17] ?? 0;
  const base = kind & 7;
  if (base < 1 || base > 3) throw new Error('This picture cannot be read.');
  const table = 18 + note;
  let at = table + colors * (colorDepth >> 3);
  const step = Math.max(1, (depth + 7) >> 3);
  const pixels = pixelsFor(width, height);
  const put = (from: number, to: number): void => {
    let [place, bits] = [from, depth];
    if (base === 1) {
      const index = step === 2 ? view.getUint16(from, true) : (bytes[from] ?? 0);
      [place, bits] = [table + index * (colorDepth >> 3), colorDepth];
    }
    if (base === 3) {
      pixels.fill(bytes[place] ?? 0, to, to + 3);
      pixels[to + 3] = bits === 16 ? (bytes[place + 1] ?? 0) : 255;
    } else if (bits === 15 || bits === 16) {
      const value = view.getUint16(place, true);
      pixels[to] = ((value >> 10) & 31) * 8.226;
      pixels[to + 1] = ((value >> 5) & 31) * 8.226;
      pixels[to + 2] = (value & 31) * 8.226;
      pixels[to + 3] = 255;
    } else {
      pixels[to] = bytes[place + 2] ?? 0;
      pixels[to + 1] = bytes[place + 1] ?? 0;
      pixels[to + 2] = bytes[place] ?? 0;
      pixels[to + 3] = bits === 32 ? (bytes[place + 3] ?? 0) : 255;
    }
  };
  let left = 0;
  let same = false;
  for (let index = 0; index < width * height && at < bytes.length; index += 1) {
    if (kind >= 8 && left === 0) {
      const head = bytes[at] ?? 0;
      at += 1;
      same = head >= 128;
      left = (head & 127) + 1;
    }
    const x = index % width;
    const y = Math.floor(index / width);
    const row = flags & 32 ? y : height - 1 - y;
    put(at, (row * width + (flags & 16 ? width - 1 - x : x)) * 4);
    if (kind >= 8) left -= 1;
    if (kind < 8 || !same || left === 0) at += step;
  }
  return [{ width, height, pixels }];
}

export const isPsd = (bytes: Uint8Array): boolean => wordAt(bytes, 0) === '8BPS';

/** A document of Photoshop as it looks with all its layers: programs keep that picture inside. */
export function readPsd(bytes: Uint8Array): readonly Frame[] {
  const view = viewOf(bytes);
  const large = view.getUint16(4) === 2;
  const channels = view.getUint16(12);
  const height = view.getUint32(14);
  const width = view.getUint32(18);
  const depth = view.getUint16(22);
  const mode = view.getUint16(24);
  if ((depth !== 8 && depth !== 16) || ![1, 2, 3, 4, 8].includes(mode))
    throw new Error('This picture cannot be read.');
  let at = 26;
  const table = at + 4;
  at += 4 + view.getUint32(at);
  at += 4 + view.getUint32(at);
  at += large ? 8 + Number(view.getBigUint64(at)) : 4 + view.getUint32(at);
  const packed = view.getUint16(at) === 1;
  if (!packed && view.getUint16(at) !== 0) throw new Error('This picture cannot be read.');
  at += 2;
  const wide = depth / 8;
  const used = Math.min(channels, mode === 4 ? 5 : mode === 3 ? 4 : 2);
  const planes: Uint8Array[] = [];
  const line = width * wide;
  let lengths = at;
  if (packed) at += height * channels * (large ? 4 : 2);
  for (let channel = 0; channel < used; channel += 1) {
    const plane = new Uint8Array(line * height);
    for (let y = 0; y < height; y += 1) {
      const row = plane.subarray(y * line, (y + 1) * line);
      if (!packed) {
        row.set(bytes.subarray(at, at + line));
        at += line;
        continue;
      }
      const size = large ? view.getUint32(lengths) : view.getUint16(lengths);
      lengths += large ? 4 : 2;
      unpackBits(bytes, at, at + size, row);
      at += size;
    }
    planes.push(plane);
  }
  const pixels = pixelsFor(width, height);
  const of = (channel: number, index: number): number => planes[channel]?.[index * wide] ?? 0;
  for (let index = 0; index < width * height; index += 1) {
    const to = index * 4;
    const first = of(0, index);
    if (mode === 3) {
      pixels.set([first, of(1, index), of(2, index), channels > 3 ? of(3, index) : 255], to);
    } else if (mode === 4) {
      // The inks are written the other way round: 255 is none.
      const black = of(3, index) / 255;
      pixels.set([first * black, of(1, index) * black, of(2, index) * black, 255], to);
    } else if (mode === 2) {
      const color = (part: number): number => bytes[table + part * 256 + first] ?? 0;
      pixels.set([color(0), color(1), color(2), 255], to);
    } else pixels.set([first, first, first, channels > 1 ? of(1, index) : 255], to);
  }
  return [{ width, height, pixels }];
}
