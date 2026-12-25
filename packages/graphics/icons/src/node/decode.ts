/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { decodePngRgba, straightToPremultipliedRgba } from './png.js';

export interface DecodedPremulImage {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

/**
 * Turns the bytes of an image that is not a PNG into premultiplied RGBA, or gives null when it
 * cannot. `@kgx/icons/canvas` has one on Skia; an application may bring its own.
 */
export type RasterDecoder = (bytes: Uint8Array, mime: string) => Promise<DecodedPremulImage | null>;

export function parseImageDataUri(dataUri: string): { mime: string; bytes: Buffer } | null {
  const base64 = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUri);
  if (base64?.[1] && base64[2]) {
    return { mime: base64[1].toLowerCase(), bytes: Buffer.from(base64[2], 'base64') };
  }
  const text = /^data:(image\/svg\+xml);charset=utf-8,(.+)$/i.exec(dataUri);
  if (!text?.[2]) return null;
  try {
    return { mime: 'image/svg+xml', bytes: Buffer.from(decodeURIComponent(text[2]), 'utf8') };
  } catch {
    return null; // A stray percent sign: the address is not an image.
  }
}

const startsWith = (bytes: Uint8Array, magic: readonly number[], at = 0): boolean =>
  magic.every((byte, index) => bytes[at + index] === byte);

/** The type of an image by its first bytes; icon themes are full of files with a wrong name. */
export function sniffImageMime(bytes: Uint8Array): string | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])) return 'image/png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
    return 'image/webp';
  if (startsWith(bytes, [0, 0, 1, 0])) return 'image/x-icon';
  const head = Buffer.from(bytes.subarray(0, 1024)).toString('utf8');
  return /<svg[\s>]/i.test(head) || /^\s*<\?xml/.test(head) ? 'image/svg+xml' : null;
}

/** PNG is read here; everything else goes to `decode`. */
export async function decodeSourceToPremulRgba(
  bytes: Uint8Array,
  mime?: string,
  decode?: RasterDecoder,
): Promise<DecodedPremulImage | null> {
  if (bytes.length === 0) return null;
  const type = sniffImageMime(bytes) ?? mime ?? 'application/octet-stream';
  if (type === 'image/png') {
    try {
      const { width, height, rgba } = decodePngRgba(bytes);
      return { width, height, rgba: straightToPremultipliedRgba(rgba) };
    } catch (error) {
      if (!decode) throw error; // Another decoder may read what this one refuses.
    }
  }
  return decode ? decode(bytes, type) : null;
}
