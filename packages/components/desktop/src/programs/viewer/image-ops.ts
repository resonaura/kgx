/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { renderMarkupLayer } from './markup/draw.js';
import { gradeImagePixels } from './grade/grade.js';
import { erase } from './select/mask.js';
import { fillOf } from './select/place.js';
import type { ImageTransform, PhotoEditState } from './types.js';

export { gradeImagePixels, type GradedResult } from './grade/grade.js';

export interface DecodedBitmap {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8ClampedArray;
  /** The picture as large as it is, when it was read by the host. */
  readonly whole?: {
    readonly width: number;
    readonly height: number;
    readonly source: CanvasImageSource;
  };
  /** Which picture of the file it is, and the sizes of all of them, where it has several. */
  readonly part?: number;
  readonly among?: readonly { readonly width: number; readonly height: number }[];
}

export interface BakedPhoto {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
  /** Left out where there are no canvases. */
  readonly canvas?: HTMLCanvasElement;
}

function newCanvas(width: number, height: number) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  return context ? { canvas, context } : null;
}

/** Turned pixels on a canvas of their own, before they are cut. */
export function turnedPhoto(
  { width, height }: { readonly width: number; readonly height: number },
  source: Uint8ClampedArray | CanvasImageSource,
  { rotation, flipH, flipV, straighten }: ImageTransform,
): HTMLCanvasElement | null {
  let from: CanvasImageSource;
  if (source instanceof Uint8ClampedArray) {
    const plain = newCanvas(width, height);
    if (!plain) return null;
    const data = plain.context.createImageData(width, height);
    data.data.set(source);
    plain.context.putImageData(data, 0, 0);
    from = plain.canvas;
  } else from = source;
  const swapped = rotation === 90 || rotation === 270;
  const wide = swapped ? height : width;
  const high = swapped ? width : height;
  const turned = newCanvas(wide, high);
  if (!turned) return null;
  const { canvas, context } = turned;
  context.translate(wide / 2, high / 2);
  // Straightened as it is seen, and large enough that no corner is empty.
  context.rotate((straighten * Math.PI) / 180);
  const fill = fillOf(wide, high, straighten);
  context.scale(fill, fill);
  context.rotate((rotation * Math.PI) / 180);
  context.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  context.drawImage(from, -width / 2, -height / 2, width, height);
  return canvas;
}

/** A photo with all that was done to it. `scale` is its size against what was worked on. */
export function bakePhoto(source: DecodedBitmap, edit: PhotoEditState, scale = 1): BakedPhoto {
  const { width, height } = source;
  const { pixels } = gradeImagePixels(source.pixels, width, height, edit, 0, scale);
  if (edit.erased) erase(pixels, width, height, edit.erased);
  const turned = turnedPhoto(source, pixels, edit.transform);
  if (turned) {
    const {
      x,
      y,
      width: w,
      height: h,
    } = edit.transform.crop ?? { x: 0, y: 0, width: 1, height: 1 };
    const wide = Math.max(1, Math.round(w * turned.width));
    const high = Math.max(1, Math.round(h * turned.height));
    const [across, down] = [
      Math.max(1, Math.round(wide * edit.size.x)),
      Math.max(1, Math.round(high * edit.size.y)),
    ];
    const out = newCanvas(across, down);
    if (out) {
      const [left, top] = [Math.round(x * turned.width), Math.round(y * turned.height)];
      out.context.imageSmoothingQuality = 'high';
      out.context.drawImage(turned, left, top, wide, high, 0, 0, across, down);
      renderMarkupLayer(out.context, edit.markup, across, down, { exporting: true });
      const { data } = out.context.getImageData(0, 0, across, down);
      const plain = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      return { width: across, height: down, pixels: plain, canvas: out.canvas };
    }
  }
  return {
    width,
    height,
    pixels: new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength),
  };
}
