/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isPng, pixelsFor, pngFrame, viewOf, wordAt, type Frame } from './types.js';

/** Colours without a mask, each with the name and the side of its picture. */
const COLORS: Readonly<Record<string, readonly [side: number, mask: string]>> = {
  is32: [16, 's8mk'],
  il32: [32, 'l8mk'],
  ih32: [48, 'h8mk'],
  it32: [128, 't8mk'],
};
/** Four bytes for a pixel, the mask first. */
const WHOLE: Readonly<Record<string, number>> = { ic04: 16, ic05: 32 };

/** Each colour of all pixels after the other, in runs of equal ones. */
function unpack(bytes: Uint8Array, start: number, planes: number, count: number): Uint8Array {
  const out = new Uint8Array(planes * count);
  let at = start;
  let to = 0;
  while (at < bytes.length && to < out.length) {
    const head = bytes[at] ?? 0;
    at += 1;
    if (head < 128) {
      const part = bytes.subarray(at, Math.min(at + head + 1, at + out.length - to));
      out.set(part, to);
      to += head + 1;
      at += head + 1;
    } else {
      out.fill(bytes[at] ?? 0, to, to + head - 125);
      to += head - 125;
      at += 1;
    }
  }
  return out;
}

export const isIcns = (bytes: Uint8Array): boolean => wordAt(bytes, 0) === 'icns';

/** Icons of a Mac, the small ones of old systems among them. */
export function readIcns(bytes: Uint8Array): readonly Frame[] {
  const view = viewOf(bytes);
  const parts = new Map<string, Uint8Array>();
  for (let at = 8; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4);
    if (size < 8) break;
    parts.set(wordAt(bytes, at), bytes.subarray(at + 8, at + size));
    at += size;
  }
  const frames: Frame[] = [];
  for (const [name, part] of parts) {
    if (isPng(part)) {
      frames.push(pngFrame(part));
      continue;
    }
    const old = COLORS[name];
    const side = old?.[0] ?? (wordAt(part, 0) === 'ARGB' ? WHOLE[name] : undefined);
    if (side === undefined) continue;
    const count = side * side;
    const mask = old ? parts.get(old[1]) : undefined;
    const planes = old ? 3 : 4;
    const start = old ? (name === 'it32' ? 4 : 0) : 4;
    const plain = old !== undefined && part.length - start === count * 4;
    const data = plain ? part : unpack(part, start, planes, count);
    const pixels = pixelsFor(side, side);
    for (let at = 0; at < count; at += 1) {
      const color = (plane: number): number =>
        plain
          ? (data[start + at * 4 + plane + 1] ?? 0)
          : (data[(plane + planes - 3) * count + at] ?? 0);
      pixels[at * 4] = color(0);
      pixels[at * 4 + 1] = color(1);
      pixels[at * 4 + 2] = color(2);
      pixels[at * 4 + 3] = old ? (mask?.[at] ?? 255) : (data[at] ?? 0);
    }
    frames.push({ width: side, height: side, pixels });
  }
  return frames;
}
