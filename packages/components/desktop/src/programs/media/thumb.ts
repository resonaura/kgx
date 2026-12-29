/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { decodeImageBytes } from '../viewer/decode.js';
import { bytesToDataUrl } from './types.js';
import { encodePng } from './png.js';

/** A picture of a file, small enough to be kept beside a text. */
export async function smallPicture(
  bytes: Uint8Array,
  name: string,
  longest = 480,
): Promise<string> {
  const { width, height, pixels } = await decodeImageBytes(bytes, name, longest);
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (context) {
      context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
      return canvas.toDataURL('image/webp', 0.82);
    }
  }
  return bytesToDataUrl(encodePng(new Uint8Array(pixels), width, height), 'image/png');
}
