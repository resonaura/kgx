/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { encodePng } from '../../media/png.js';
import { decodeImageBytes } from '../../viewer/decode.js';
import { canvasBytes } from '../../viewer/export.js';
import { picturePdf } from '../../viewer/pdf/picture.js';
import { Trouble } from '../actions/types.js';
import { fileOf, type Doc } from './items.js';

const LONGEST = 8192;
const FORMATS = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp', pdf: '' } as const;
export type PictureFormat = keyof typeof FORMATS;
export const isFormat = (name: string): name is PictureFormat => Object.hasOwn(FORMATS, name);

const stem = (name: string): string => name.replace(/\.[^.]+$/, '') || 'Image';

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Trouble('Pictures cannot be drawn here.');
  return [canvas, context];
}

/** A picture in another size, another format, or both. A side of zero follows the other one. */
export async function madePicture(
  file: Doc,
  {
    width: wide = 0,
    height: high = 0,
    format,
  }: { readonly width?: number; readonly height?: number; readonly format?: PictureFormat },
): Promise<Doc> {
  if (!file.mime.startsWith('image/')) throw new Trouble('This is no picture.');
  const source = await decodeImageBytes(file.bytes, file.name, LONGEST);
  const share = source.width / source.height;
  const fit = (side: number): number => Math.max(1, Math.min(LONGEST, Math.round(side)));
  const width = fit(wide || (high ? high * share : source.width));
  const height = fit(high || (wide ? wide / share : source.height));
  const ending = /\.jpe?g$/i.test(file.name) ? 'jpeg' : /\.webp$/i.test(file.name) ? 'webp' : 'png';
  const as = format ?? ending;
  if (typeof document === 'undefined') {
    // Without a canvas a picture can change its format to those that are written here.
    if (as !== 'png' || width !== source.width || height !== source.height)
      throw new Trouble('Pictures cannot be drawn here.');
    return fileOf(
      `${stem(file.name)}.png`,
      encodePng(new Uint8Array(source.pixels), width, height),
    );
  }
  const [whole, onto] = canvasOf(source.width, source.height);
  onto.putImageData(
    new ImageData(new Uint8ClampedArray(source.pixels), source.width, source.height),
    0,
    0,
  );
  const [canvas, context] = canvasOf(width, height);
  context.imageSmoothingQuality = 'high';
  if (as === 'jpeg' || as === 'pdf') {
    // Neither has holes: they become paper, and not black.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(whole, 0, 0, width, height);
  if (as === 'pdf') {
    const { data } = context.getImageData(0, 0, width, height);
    const jpeg = canvasBytes(canvas, 'image/jpeg', 0.9);
    const page = { width, height, pixels: new Uint8Array(data), dpi: 144, jpeg };
    return fileOf(`${stem(file.name)}.pdf`, picturePdf(page, stem(file.name)));
  }
  const bytes = canvasBytes(canvas, FORMATS[as], 0.9);
  if (!bytes) throw new Trouble('This format cannot be written here.');
  return fileOf(`${stem(file.name)}.${as === 'jpeg' ? 'jpg' : as}`, bytes);
}
