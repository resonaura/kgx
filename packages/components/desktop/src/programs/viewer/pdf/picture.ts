/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { deflateZlib } from '../../media/png.js';
import type { PdfDict, PdfName, PdfRef, PdfStream, PdfValue } from './objects.js';
import { ascii, packPdf } from './say.js';
import { encodePdfText } from './text.js';

const name = (value: string): PdfName => ({ kind: 'name', name: value });
const dict = (entries: Readonly<Record<string, PdfValue>>): PdfDict => ({ kind: 'dict', entries });
const ref = (to: number): PdfRef => ({ kind: 'ref', ref: to, gen: 0 });
const stream = (entries: Readonly<Record<string, PdfValue>>, bytes: Uint8Array): PdfStream => ({
  kind: 'stream',
  dict: dict(entries),
  bytes,
});

export interface PagePicture {
  readonly width: number;
  readonly height: number;
  /** Four bytes for a pixel. */
  readonly pixels: Uint8Array;
  /** The same picture as a JPEG, where that is smaller and loses no holes. */
  readonly jpeg: Uint8Array | null;
  readonly dpi: number;
}

/** A document of one page that is as large as the picture on it. */
export function picturePdf(picture: PagePicture, title: string): Uint8Array {
  const { width, height, pixels, jpeg, dpi } = picture;
  const [wide, high] = [width, height].map((side) => Number(((side / dpi) * 72).toFixed(2)));
  const objects = new Map<number, PdfValue>([
    [1, dict({ Type: name('Catalog'), Pages: ref(2) })],
    [2, dict({ Type: name('Pages'), Kids: [ref(3)], Count: 1 })],
    [
      3,
      dict({
        Type: name('Page'),
        Parent: ref(2),
        MediaBox: [0, 0, wide ?? width, high ?? height],
        Resources: dict({ XObject: dict({ Picture: ref(5) }) }),
        Contents: ref(4),
      }),
    ],
    [4, stream({}, ascii(`q ${wide} 0 0 ${high} 0 0 cm /Picture Do Q`))],
    [6, dict({ Title: encodePdfText(title), Producer: 'YuzuOS Viewer' })],
  ]);
  const sheet = {
    Type: name('XObject'),
    Subtype: name('Image'),
    Width: width,
    Height: height,
    BitsPerComponent: 8,
  };
  if (jpeg) {
    const entries = { ...sheet, ColorSpace: name('DeviceRGB'), Filter: name('DCTDecode') };
    objects.set(5, stream(entries, jpeg));
  } else {
    const count = width * height;
    const colors = new Uint8Array(count * 3);
    const alpha = new Uint8Array(count);
    for (let at = 0; at < count; at += 1) {
      colors.set(pixels.subarray(at * 4, at * 4 + 3), at * 3);
      alpha[at] = pixels[at * 4 + 3] ?? 255;
    }
    const packed = { ...sheet, Filter: name('FlateDecode') };
    const holes = alpha.some((value) => value < 255);
    if (holes)
      objects.set(7, stream({ ...packed, ColorSpace: name('DeviceGray') }, deflateZlib(alpha)));
    const entries = {
      ...packed,
      ColorSpace: name('DeviceRGB'),
      ...(holes ? { SMask: ref(7) } : {}),
    };
    objects.set(5, stream(entries, deflateZlib(colors)));
  }
  return packPdf(objects, dict({ Root: ref(1), Info: ref(6) }));
}
