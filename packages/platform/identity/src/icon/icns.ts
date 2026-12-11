/* SPDX-License-Identifier: Apache-2.0. */
import { encodePng, type Rgba } from '../image/png.js';

/** ICNS element types that hold a PNG, by pixel size; several are a smaller size at 2x. */
export const ICNS_TYPES: readonly { readonly type: string; readonly size: number }[] = [
  { type: 'icp4', size: 16 },
  { type: 'icp5', size: 32 },
  { type: 'ic11', size: 32 },
  { type: 'icp6', size: 64 },
  { type: 'ic12', size: 64 },
  { type: 'ic07', size: 128 },
  { type: 'ic08', size: 256 },
  { type: 'ic13', size: 256 },
  { type: 'ic09', size: 512 },
  { type: 'ic14', size: 512 },
  { type: 'ic10', size: 1024 },
];

/** The sizes an `.icns` needs. */
export const ICNS_SIZES = [...new Set(ICNS_TYPES.map(({ size }) => size))];

/** Writes an `.icns` from one image per size in `ICNS_SIZES`. */
export function writeIcns(images: ReadonlyMap<number, Rgba>): Uint8Array {
  const pngs = new Map([...images].map(([size, image]) => [size, encodePng(image)]));
  const elements = ICNS_TYPES.flatMap(({ type, size }) => {
    const png = pngs.get(size);
    return png ? [{ type, png }] : [];
  });
  const total = elements.reduce((sum, { png }) => sum + 8 + png.length, 8);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set([0x69, 0x63, 0x6e, 0x73]);
  view.setUint32(4, total);
  let at = 8;
  for (const { type, png } of elements) {
    for (let i = 0; i < 4; i += 1) out[at + i] = type.charCodeAt(i);
    view.setUint32(at + 4, 8 + png.length);
    out.set(png, at + 8);
    at += 8 + png.length;
  }
  return out;
}

/** The element types of an `.icns`, to check a supplied file. */
export function readIcnsTypes(bytes: Uint8Array): string[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 8 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'icns') {
    throw new Error('Not an ICNS file.');
  }
  const types: string[] = [];
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = view.getUint32(at + 4);
    if (length < 8) throw new Error('ICNS element with an invalid length.');
    types.push(String.fromCharCode(...bytes.subarray(at, at + 4)));
    at += length;
  }
  return types;
}
