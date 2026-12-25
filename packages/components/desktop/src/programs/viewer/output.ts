/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { encodePng } from '../media/png.js';
import { base64ToBytes, mimeOf } from '../media/types.js';
import { decodeImageBytes } from './decode.js';
import { withExif } from '../media/exif.js';
import { bakePhoto, type BakedPhoto } from './image-ops.js';
import { writePdf } from './pdf/writer.js';
import type { ViewerState } from './session-state.js';

export interface Output {
  readonly bytes: Uint8Array;
  readonly name: string;
  readonly mime: string;
  /** The format of the document cannot be written, so this has to go beside it. */
  readonly beside: boolean;
}

/** The longest side that canvases have everywhere. */
const LONGEST = 16_384;
const QUALITY = 0.94;

function inFormat({ canvas }: BakedPhoto, mime: string): Uint8Array | null {
  if (!canvas || (mime !== 'image/jpeg' && mime !== 'image/webp')) return null;
  const head = `data:${mime};base64,`;
  // One that does not know the format answers with a PNG.
  const url = canvas.toDataURL(mime, QUALITY);
  return url.startsWith(head) ? base64ToBytes(url.slice(head.length)) : null;
}

/** The document with its changes, in its own format and size where that can be written. */
export async function outputOf(
  state: ViewerState,
  original: Uint8Array | null,
): Promise<Output | null> {
  const { name, bitmap, pdf } = state;
  const mime = mimeOf(name);
  if (state.kind === 'pdf' && pdf) return { bytes: writePdf(pdf), name, mime, beside: false };
  if (state.kind !== 'image' || !bitmap) return null;
  const whole = original ? await decodeImageBytes(original, name, LONGEST) : bitmap;
  const photo = bakePhoto(whole, state.photoEdit, whole.width / bitmap.width);
  const own = inFormat(photo, mime);
  if (own) {
    const bytes = mime === 'image/jpeg' && original ? withExif(own, original) : own;
    return { bytes, name, mime, beside: false };
  }
  return {
    bytes: encodePng(photo.pixels, photo.width, photo.height),
    name: mime === 'image/png' ? name : `${name.replace(/\.[^.]+$/, '')}.png`,
    mime: 'image/png',
    beside: mime !== 'image/png',
  };
}
