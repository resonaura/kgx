/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** One picture of a file that may have several: as pixels, or as a file that browsers read. */
export type Frame = {
  readonly width: number;
  readonly height: number;
} & (
  | { readonly pixels: Uint8ClampedArray; readonly file?: undefined }
  | { readonly file: Uint8Array; readonly mime: string; readonly pixels?: undefined }
);

export const viewOf = (bytes: Uint8Array): DataView =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** More than any picture that is meant to be seen: a file that says so is broken. */
const MOST = 268_435_456;
export function pixelsFor(width: number, height: number): Uint8ClampedArray {
  if (!(width > 0 && height > 0) || width * height * 4 > MOST)
    throw new Error('This picture cannot be read.');
  return new Uint8ClampedArray(width * height * 4);
}

export const isPng = (bytes: Uint8Array): boolean =>
  bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;

export function pngFrame(file: Uint8Array): Frame {
  const view = viewOf(file);
  return { width: view.getUint32(16), height: view.getUint32(20), file, mime: 'image/png' };
}

export const wordAt = (bytes: Uint8Array, at: number, length = 4): string =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/** Unpacks runs as PackBits writes them: a count, then bytes, or one byte many times. */
export function unpackBits(bytes: Uint8Array, start: number, end: number, out: Uint8Array): number {
  let at = start;
  let to = 0;
  while (at < end && to < out.length) {
    const count = bytes[at] ?? 0;
    at += 1;
    if (count < 128) {
      const part = bytes.subarray(at, Math.min(end, at + count + 1, at + out.length - to));
      out.set(part, to);
      to += part.length;
      at += count + 1;
    } else if (count > 128) {
      out.fill(bytes[at] ?? 0, to, Math.min(out.length, to + 257 - count));
      to += 257 - count;
      at += 1;
    }
  }
  return at;
}
