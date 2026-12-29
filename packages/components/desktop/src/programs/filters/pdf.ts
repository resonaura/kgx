/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { deflateZlib } from '../media/png.js';
import { decodeImageBytes } from '../viewer/decode.js';
import { canvasBytes } from '../media/canvas.js';
import { bakePhoto } from '../viewer/image-ops.js';
import { readPdfObjects } from '../viewer/pdf/file.js';
import {
  getField,
  isDict,
  isRef,
  isStream,
  nameOf,
  type PdfDict,
  type PdfName,
  type PdfStream,
  type PdfValue,
} from '../viewer/pdf/objects.js';
import { ascii, packPdf } from '../viewer/pdf/say.js';
import { DEFAULT_PHOTO_EDIT } from '../viewer/presets.js';
import type { ColorFilter } from './filter.js';

const name = (value: string): PdfName => ({ kind: 'name', name: value });
const dict = (entries: Readonly<Record<string, PdfValue>>): PdfDict => ({ kind: 'dict', entries });
const said = (value: number): string => String(Number(value.toFixed(4)));

export interface SmallPicture {
  readonly bytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}
/** A JPEG as a smaller one. Null where this host cannot write one. */
export type Shrink = (
  jpeg: Uint8Array,
  longest: number,
  quality: number,
) => Promise<SmallPicture | null>;

const shrinkHere: Shrink = async (jpeg, longest, quality) => {
  const bitmap = await decodeImageBytes(jpeg, 'picture.jpg', longest);
  const { canvas, width, height } = bakePhoto(bitmap, DEFAULT_PHOTO_EDIT);
  const bytes = canvas ? canvasBytes(canvas, 'image/jpeg', quality) : null;
  return bytes && { bytes, width, height };
};

/** Smaller pictures of the kinds that take the most room. One that would grow stays as it was. */
async function smaller(
  picture: PdfStream,
  { longest, quality }: NonNullable<ColorFilter['pictures']>,
  shrink: Shrink,
): Promise<PdfStream> {
  const { entries } = picture.dict;
  // Four inks would need the profile of their press, and a decode table changes what bytes mean.
  if (
    nameOf(entries.Filter) !== 'DCTDecode' ||
    nameOf(entries.ColorSpace) !== 'DeviceRGB' ||
    entries.Decode !== undefined
  )
    return picture;
  const next = await shrink(picture.bytes, longest, quality);
  if (!next || next.bytes.length >= picture.bytes.length) return picture;
  const { bytes, width, height } = next;
  return { kind: 'stream', dict: dict({ ...entries, Width: width, Height: height }), bytes };
}

/**
 * The same document seen through a filter. The colours are changed by a sheet over each page, so
 * letters stay letters and lines stay sharp at any size.
 */
export async function filterPdf(
  bytes: Uint8Array,
  filter: ColorFilter,
  shrink: Shrink = shrinkHere,
): Promise<Uint8Array> {
  const file = await readPdfObjects(bytes);
  if (file.trailer.Encrypt !== undefined)
    throw new Error('This PDF is protected and cannot be changed by a filter.');
  const objects = new Map(file.objects);
  let next = Math.max(0, ...objects.keys()) + 1;
  const add = (value: PdfValue): PdfValue => {
    objects.set(next, value);
    next += 1;
    return { kind: 'ref', ref: next - 1, gen: 0 };
  };
  const { tint, strength, light, pictures } = filter;
  const lines: string[] = [];
  const states: Record<string, PdfValue> = {};
  const sheet = (state: string, color: readonly number[]): void =>
    void lines.push(`q /${state} gs ${color.map(said).join(' ')} rg BOX re f Q`);
  if (tint && strength > 0) {
    states.KgxTint = add(dict({ Type: name('ExtGState'), BM: name('Color'), ca: strength }));
    sheet('KgxTint', tint);
  }
  if (light !== 0) {
    states.KgxLight = add(
      dict({ Type: name('ExtGState'), BM: name('Normal'), ca: Math.abs(light) }),
    );
    sheet('KgxLight', light > 0 ? [1, 1, 1] : [0, 0, 0]);
  }
  if (lines.length > 0)
    for (const [id, value] of new Map(objects)) {
      if (!isDict(value) || nameOf(getField(value, 'Type')) !== 'Page') continue;
      const inherited = (key: string): PdfValue | undefined => {
        let from: PdfValue | undefined = value;
        for (let step = 0; isDict(from) && step < 32; step += 1) {
          const own: PdfValue | undefined = file.deref(getField(from, key));
          if (own !== undefined && own !== null) return own;
          from = file.deref(getField(from, 'Parent'));
        }
        return undefined;
      };
      const media = inherited('MediaBox');
      const [x1 = 0, y1 = 0, x2 = 612, y2 = 792] = Array.isArray(media)
        ? media.map((one) => (typeof one === 'number' ? one : 0))
        : [];
      const box = [x1, y1, x2 - x1, y2 - y1].map(said).join(' ');
      const own = inherited('Resources');
      const resources = isDict(own) ? own.entries : {};
      const had = file.deref(resources.ExtGState);
      const contents = getField(value, 'Contents');
      const whole = isRef(contents) ? file.deref(contents) : contents;
      const parts = Array.isArray(whole) ? whole : contents === undefined ? [] : [contents];
      const stream = (text: string): PdfValue =>
        add({
          kind: 'stream',
          dict: dict({ Filter: name('FlateDecode') }),
          bytes: deflateZlib(ascii(text)),
        });
      objects.set(
        id,
        dict({
          ...value.entries,
          Resources: dict({
            ...resources,
            ExtGState: dict({ ...(isDict(had) ? had.entries : {}), ...states }),
          }),
          // The paper is drawn too: a colour needs something under it whose light it can take.
          Contents: [
            stream(`q 1 1 1 rg ${box} re f Q q\n`),
            ...parts,
            stream(`\nQ\n${lines.join('\n').replaceAll('BOX', box)}\n`),
          ],
        }),
      );
    }
  if (pictures)
    for (const [id, value] of new Map(objects))
      if (isStream(value) && nameOf(getField(value.dict, 'Subtype')) === 'Image')
        objects.set(id, await smaller(value, pictures, shrink));
  // Rolls of objects and tables of places are written anew.
  for (const [id, value] of new Map(objects))
    if (isStream(value) && ['ObjStm', 'XRef'].includes(nameOf(getField(value.dict, 'Type'))))
      objects.delete(id);
  const { Root, Info, ID } = file.trailer;
  return packPdf(
    objects,
    dict({
      ...(Root === undefined ? {} : { Root }),
      ...(Info === undefined ? {} : { Info }),
      ...(ID === undefined ? {} : { ID }),
    }),
  );
}
