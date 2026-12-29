/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { filterPixels, type ColorFilter } from '../filters/filter.js';
import { filterPdf } from '../filters/pdf.js';
import { canvasBytes } from '../media/canvas.js';
import { withDensity } from '../media/density.js';
import { withExif } from '../media/exif.js';
import { withKeywords } from '../media/keywords.js';
import { encodePng } from '../media/png.js';
import { mimeOf } from '../media/types.js';
import { decodeImageBytes } from './decode.js';
import { bakePhoto, type BakedPhoto } from './image-ops.js';
import { renderMarkupLayer } from './markup/draw.js';
import { LONGEST } from './panels/units.js';
import { lockPdf } from './pdf/lock.js';
import { paperOf } from './pdf/paper.js';
import { picturePdf } from './pdf/picture.js';
import { effectivePageSize } from './pdf/types.js';
import { writePdf } from './pdf/writer.js';
import type { ViewerState } from './session-state.js';

export type ExportFormat = 'png' | 'jpeg' | 'webp' | 'pdf';

export interface ExportChoice {
  readonly format: ExportFormat;
  /** 0 to 1, for the formats that leave something out. */
  readonly quality: number;
  /** Points on an inch of a page that becomes a picture. */
  readonly dpi: number;
  /** Protects a PDF. Empty for none. */
  readonly password: string;
  /** All colours go through this one. */
  readonly filter?: ColorFilter;
}

export interface Exported {
  readonly bytes: Uint8Array;
  readonly name: string;
  readonly mime: string;
}

/** What is given away, ready to be written in any of the formats. */
export interface ExportPicture extends BakedPhoto {
  readonly dpi: number;
  readonly holes: boolean;
}

const MIMES: Readonly<Record<ExportFormat, string>> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
};
const ENDINGS: Readonly<Record<ExportFormat, string>> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  pdf: 'pdf',
};

/** A JPEG has no holes: they become paper, and not black. */
function onPaper(from: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = from.width;
  canvas.height = from.height;
  const context = canvas.getContext('2d');
  if (!context) return from;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(from, 0, 0);
  return canvas;
}

function withHoles(photo: BakedPhoto, dpi: number): ExportPicture {
  let holes = false;
  for (let at = 3; at < photo.pixels.length && !holes; at += 4)
    holes = (photo.pixels[at] ?? 255) < 255;
  return { ...photo, dpi, holes };
}

/** The photo with its changes, or the page that is shown, as a picture. */
export async function pictureToExport(
  state: ViewerState,
  original: Uint8Array | null,
  dpi: number,
): Promise<ExportPicture | null> {
  const { bitmap, pdf, pageIndex, name } = state;
  if (state.kind === 'image' && bitmap) {
    const whole = original ? await decodeImageBytes(original, name, LONGEST, bitmap.part) : bitmap;
    const photo = bakePhoto(whole, state.photoEdit, whole.width / bitmap.width);
    return withHoles(photo, state.photoEdit.size.dpi);
  }
  const page = pdf?.pages[pageIndex];
  if (!page) return null;
  const paper = await paperOf(page, dpi / 72);
  if (!paper) return null;
  const canvas = onPaper(paper);
  const { width, height } = canvas;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const seen = effectivePageSize(page);
  renderMarkupLayer(context, page.markup, width, height, {
    exporting: true,
    unit: width / seen.width,
  });
  const { data } = context.getImageData(0, 0, width, height);
  const pixels = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  // A very large page is drawn smaller than it was asked for, and stays as large on paper.
  return { width, height, pixels, canvas, dpi: (width / seen.width) * 72, holes: false };
}

/** The same picture through a filter; the one that was drawn stays for the next one. */
function filtered(picture: ExportPicture, filter: ColorFilter): ExportPicture {
  const { width, height, canvas: drawn, ...rest } = picture;
  const pixels = new Uint8Array(picture.pixels);
  filterPixels(pixels, filter);
  if (!drawn) return { ...rest, width, height, pixels };
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This picture cannot be drawn here.');
  context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
  return { ...rest, width, height, pixels, canvas };
}

function encoded(
  picture: ExportPicture,
  mime: string,
  quality: number,
  original: Uint8Array | null,
): Uint8Array {
  const { canvas, dpi, holes, pixels, width, height } = picture;
  if (mime === 'image/png') return withDensity(encodePng(pixels, width, height), mime, dpi);
  const flat = canvas && mime === 'image/jpeg' && holes ? onPaper(canvas) : canvas;
  const bytes = flat ? canvasBytes(flat, mime, quality) : null;
  if (!bytes) throw new Error('This format cannot be written here.');
  const dense = withDensity(bytes, mime, dpi);
  return mime === 'image/jpeg' && original ? withExif(dense, original) : dense;
}

/** The document in another format, or in its own with a password. */
export async function exported(
  state: ViewerState,
  original: Uint8Array | null,
  plain: ExportPicture | null,
  { format, quality, password, filter }: ExportChoice,
): Promise<Exported> {
  const picture = plain && filter ? filtered(plain, filter) : plain;
  const stem = state.name.replace(/\.[^.]+$/, '');
  const mime = MIMES[format];
  const many = format !== 'pdf' && (state.pdf?.pages.length ?? 0) > 1;
  const name = `${stem}${many ? ` ${state.pageIndex + 1}` : ''}.${ENDINGS[format]}`;
  const from = original && mimeOf(state.name) === 'image/jpeg' ? original : null;
  if (format !== 'pdf') {
    if (!picture) throw new Error('This page cannot be drawn here.');
    const words = state.photoEdit.keywords ?? state.about.keywords;
    const bytes = encoded(picture, mime, quality, from);
    return { bytes: state.pdf ? bytes : withKeywords(bytes, words), name, mime };
  }
  let bytes: Uint8Array;
  if (state.kind === 'pdf' && state.pdf) {
    bytes = writePdf(state.pdf);
    if (filter) bytes = await filterPdf(bytes, filter);
  } else if (picture) {
    const { canvas, holes } = picture;
    const jpeg = canvas && !holes ? canvasBytes(canvas, 'image/jpeg', quality) : null;
    bytes = picturePdf({ ...picture, jpeg }, stem);
  } else throw new Error('This document cannot be written as a PDF.');
  return { bytes: password ? await lockPdf(bytes, password) : bytes, name, mime };
}
