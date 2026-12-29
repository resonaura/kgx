/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PrintSource } from '../../core/printing.js';
import { mediaKindOf } from '../media/types.js';
import { dataBytes } from '../notes/host.js';
import { decodeImageBytes } from '../viewer/decode.js';
import { canvasBytes } from '../viewer/export.js';
import { flowPdf, type LoadPicture } from './paper/flow.js';
import { Ink, type PaperPicture } from './paper/ink.js';

/** Dots on the longer side that a printer can still show on a large sheet. */
const DOTS = 3300;
const QUALITY = 0.9;
/** Of a picture that does not say how large it is. */
const DPI = 150;

/** The pixels for paper, as a JPEG where the picture has no holes. */
export function forPaper(width: number, height: number, pixels: Uint8Array): PaperPicture {
  let holes = false;
  for (let at = 3; at < pixels.length && !holes; at += 4) holes = (pixels[at] ?? 255) < 255;
  const plain = { width, height, pixels };
  if (holes || typeof document === 'undefined') return plain;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return plain;
  context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
  const jpeg = canvasBytes(canvas, 'image/jpeg', QUALITY);
  return jpeg ? { ...plain, jpeg } : plain;
}

export async function readPicture(bytes: Uint8Array, name: string): Promise<PaperPicture> {
  const { width, height, pixels } = await decodeImageBytes(bytes, name, DOTS);
  return forPaper(width, height, new Uint8Array(pixels));
}

/** A picture in the text itself; others were left out before. */
const load: LoadPicture = async (src) => {
  if (!src.startsWith('data:')) return null;
  const kind = /^data:image\/([a-z0-9+.-]+)/i.exec(src)?.[1] ?? 'png';
  return readPicture(dataBytes(src), `picture.${kind === 'svg+xml' ? 'svg' : kind}`);
};

/** A text with its looks: a note, a letter, a document. */
export const htmlSource = (html: string, title: string): PrintSource => ({
  title,
  flows: true,
  make: (sheet) => flowPdf(html, title, sheet, load),
});

const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
export const textSource = (text: string, title: string): PrintSource =>
  htmlSource(`<pre style="white-space:pre-wrap">${escaped(text)}</pre>`, title);

export const pdfSource = (bytes: Uint8Array, title: string): PrintSource => ({
  title,
  flows: false,
  make: () => Promise.resolve(bytes),
});

/** Pictures, each on a page of its own. */
export const picturesSource = (
  pictures: readonly (() => Promise<PaperPicture>)[],
  title: string,
): PrintSource => {
  let made: Promise<Uint8Array> | undefined;
  const make = async (): Promise<Uint8Array> => {
    const ink = new Ink({ width: 1, height: 1 });
    for (const [at, read] of pictures.entries()) {
      const picture = await read();
      const size = {
        width: (picture.width / DPI) * 72,
        height: (picture.height / DPI) * 72,
      };
      ink.page(size);
      ink.picture(at, picture, 0, 0, size);
    }
    return ink.finish(title);
  };
  return { title, flows: false, make: () => (made ??= make()) };
};

const TEXTS =
  /\.(txt|md|markdown|csv|json|log|xml|ya?ml|toml|ini|conf|[cm]?[jt]sx?|css|py|rs|go|sh|c|h|cpp)$/i;

/** A file as something to print; null where nobody can lay it out. */
export function fileSource(name: string, bytes: Uint8Array): PrintSource | null {
  const kind = mediaKindOf(name);
  if (kind === 'pdf') return pdfSource(bytes, name);
  if (kind === 'image') return picturesSource([() => readPicture(bytes, name)], name);
  if (/\.html?$/i.test(name)) return htmlSource(new TextDecoder().decode(bytes), name);
  return kind === 'text' || TEXTS.test(name)
    ? textSource(new TextDecoder().decode(bytes), name)
    : null;
}
