/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { encodePng } from '../media/png.js';
import { mimeOf } from '../media/types.js';
import { decodeImageBytes } from '../viewer/decode.js';
import { canvasBytes } from '../media/canvas.js';
import { bakePhoto } from '../viewer/image-ops.js';
import { DEFAULT_PHOTO_EDIT } from '../viewer/presets.js';
import { filterPixels, type ColorFilter } from './filter.js';
import { filterPdf } from './pdf.js';

const LONGEST = 8192;
const QUALITY = 0.92;

/** A PDF or a picture through a filter, in its own format where this host can write that one. */
export async function filterFile(
  name: string,
  bytes: Uint8Array,
  filter: ColorFilter,
): Promise<{ readonly name: string; readonly bytes: Uint8Array }> {
  if (mimeOf(name) === 'application/pdf') return { name, bytes: await filterPdf(bytes, filter) };
  const { pictures } = filter;
  const bitmap = await decodeImageBytes(bytes, name, pictures?.longest ?? LONGEST);
  filterPixels(bitmap.pixels, filter);
  const { whole: _, ...own } = bitmap;
  const { canvas, pixels, width, height } = bakePhoto(own, DEFAULT_PHOTO_EDIT);
  const stem = name.replace(/\.[^.]+$/, '');
  if (canvas && (pictures || mimeOf(name) === 'image/jpeg')) {
    const jpeg = canvasBytes(canvas, 'image/jpeg', pictures?.quality ?? QUALITY);
    if (jpeg) return { name: `${stem}.jpg`, bytes: jpeg };
  }
  return { name: `${stem}.png`, bytes: encodePng(pixels, width, height) };
}
