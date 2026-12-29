/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { encodePng } from '../media/png.js';
import { takesKeywords, withKeywords } from '../media/keywords.js';
import { mimeOf } from '../media/types.js';
import type { PrintSource } from '../../core/printing.js';
import { fileSource, pdfSource } from '../print/source.js';
import { decodeImageBytes } from './decode.js';
import { withDensity } from '../media/density.js';
import { withExif } from '../media/exif.js';
import { canvasBytes } from '../media/canvas.js';
import { LONGEST } from './panels/units.js';
import { bakePhoto, type BakedPhoto } from './image-ops.js';
import { lockPdf } from './pdf/lock.js';
import { writePdf } from './pdf/writer.js';
import { isPhotoEdited } from './presets.js';
import type { ViewerState } from './session-state.js';

export interface Output {
  readonly bytes: Uint8Array;
  readonly name: string;
  readonly mime: string;
  /** The format of the document cannot be written, so this has to go beside it. */
  readonly beside: boolean;
}

const QUALITY = 0.94;

function inFormat({ canvas }: BakedPhoto, mime: string): Uint8Array | null {
  if (!canvas || (mime !== 'image/jpeg' && mime !== 'image/webp')) return null;
  return canvasBytes(canvas, mime, QUALITY);
}

/** The document with its changes, in its own format and size where that can be written. */
export async function outputOf(
  state: ViewerState,
  original: Uint8Array | null,
): Promise<Output | null> {
  const { name, bitmap, pdf } = state;
  const mime = mimeOf(name);
  if (state.kind === 'pdf' && pdf) {
    const bytes = writePdf(pdf);
    // One that came with a password keeps it.
    const { password } = state;
    return { bytes: password ? await lockPdf(bytes, password) : bytes, name, mime, beside: false };
  }
  if (state.kind !== 'image' || !bitmap) return null;
  const { keywords: wanted, ...rest } = state.photoEdit;
  const words = wanted ?? state.about.keywords;
  // Words alone go into the file as it is: a photo that is written anew loses a little each time.
  if (original && wanted && takesKeywords(name) && !isPhotoEdited(rest))
    return { bytes: withKeywords(original, wanted), name, mime, beside: false };
  const whole = original ? await decodeImageBytes(original, name, LONGEST, bitmap.part) : bitmap;
  const photo = bakePhoto(whole, state.photoEdit, whole.width / bitmap.width);
  const { dpi } = state.photoEdit.size;
  // A JPEG has no holes: what was taken out of the picture would become black.
  const own = mime === 'image/jpeg' && state.photoEdit.erased ? null : inFormat(photo, mime);
  if (own) {
    const dense = withDensity(own, mime, dpi);
    const bytes = mime === 'image/jpeg' && original ? withExif(dense, original) : dense;
    return { bytes: withKeywords(bytes, words), name, mime, beside: false };
  }
  const png = withDensity(encodePng(photo.pixels, photo.width, photo.height), 'image/png', dpi);
  return {
    bytes: withKeywords(png, words),
    name: mime === 'image/png' ? name : `${name.replace(/\.[^.]+$/, '')}.png`,
    mime: 'image/png',
    beside: mime !== 'image/png',
  };
}

/** The document as it is to be printed; `bytes` are those of a file that is called `as`. */
export function printable({ pdf, name }: ViewerState, bytes: Uint8Array, as = name): PrintSource {
  // One with a password is open here: its pages are written without it.
  if (pdf) return pdfSource(writePdf(pdf), name);
  const source = fileSource(as, bytes);
  if (!source) throw new Error('This document cannot be printed.');
  return { ...source, title: name };
}
