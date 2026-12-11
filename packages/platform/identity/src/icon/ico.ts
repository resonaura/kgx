/* SPDX-License-Identifier: Apache-2.0. */
import { decodePng, encodePng, isPng, type Rgba } from '../image/png.js';
import { bmpInfo, decodeIconBmp, encodeIconBmp, type BmpDepth } from './bmp.js';

/** One image of an `.ico` file, kept as its original bytes. */
export interface IcoEntry {
  readonly size: number;
  /** Bits per pixel; PNG entries count as 32. */
  readonly depth: number;
  readonly format: 'png' | 'bmp';
  readonly bytes: Uint8Array;
}

/** Reads the entries of an `.ico` file. Sizes come from each image, not the directory. */
export function readIco(bytes: Uint8Array): IcoEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 6 || view.getUint16(0, true) !== 0 || view.getUint16(2, true) !== 1) {
    throw new Error('Not an ICO file.');
  }
  const count = view.getUint16(4, true);
  return Array.from({ length: count }, (_, i) => {
    const at = 6 + i * 16;
    const length = view.getUint32(at + 8, true);
    const offset = view.getUint32(at + 12, true);
    const image = bytes.subarray(offset, offset + length);
    if (isPng(image)) {
      const { width } = decodePng(image);
      return { size: width, depth: 32, format: 'png', bytes: image };
    }
    const { width, depth } = bmpInfo(image);
    return { size: width, depth, format: 'bmp', bytes: image };
  });
}

/** The pixels of an entry. */
export function decodeIcoEntry(entry: IcoEntry): Rgba {
  return entry.format === 'png' ? decodePng(entry.bytes) : decodeIconBmp(entry.bytes);
}

/** An entry for `image` at `depth`; `png` stores it compressed, which only Vista and later read. */
export function icoEntry(image: Rgba, depth: BmpDepth | 'png'): IcoEntry {
  if (depth === 'png')
    return { size: image.width, depth: 32, format: 'png', bytes: encodePng(image) };
  return { size: image.width, depth, format: 'bmp', bytes: encodeIconBmp(image, depth) };
}

/** Writes entries as an `.ico`, largest and deepest first. */
export function writeIco(entries: readonly IcoEntry[]): Uint8Array {
  const sorted = [...entries].sort((a, b) => b.size - a.size || b.depth - a.depth);
  const header = 6 + sorted.length * 16;
  const total = sorted.reduce((sum, entry) => sum + entry.bytes.length, header);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, sorted.length, true);
  let offset = header;
  sorted.forEach((entry, i) => {
    const at = 6 + i * 16;
    out[at] = entry.size >= 256 ? 0 : entry.size;
    out[at + 1] = entry.size >= 256 ? 0 : entry.size;
    out[at + 2] = entry.depth === 4 ? 16 : 0;
    view.setUint16(at + 4, 1, true);
    view.setUint16(at + 6, entry.depth, true);
    view.setUint32(at + 8, entry.bytes.length, true);
    view.setUint32(at + 12, offset, true);
    out.set(entry.bytes, offset);
    offset += entry.bytes.length;
  });
  return out;
}
