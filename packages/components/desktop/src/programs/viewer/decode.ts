/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fileOf, framesOf } from '../media/formats/index.js';
import { bytesToDataUrl, mimeOf } from '../media/types.js';
import { decodePng } from '../media/unpng.js';
import type { DecodedBitmap } from './image-ops.js';

/** The longest side of what is worked on. Saving works on the whole photo. */
const EDIT_EDGE = 1280;
/** For a drawing that does not say how large it is. */
const DRAWING = 1024;

interface Loaded {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
}

function throughElement(bytes: Uint8Array, mime: string): Promise<Loaded | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () =>
      resolve({
        source: image,
        width: image.naturalWidth || DRAWING,
        height: image.naturalHeight || DRAWING,
      });
    image.onerror = () => resolve(null);
    image.src = bytesToDataUrl(bytes, mime);
  });
}

async function loadedFrom(bytes: Uint8Array, mime: string): Promise<Loaded | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const source = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }));
      if (source.width > 0) return { source, width: source.width, height: source.height };
    } catch {
      // Browsers read drawings only as an element of a page.
    }
  }
  return throughElement(bytes, mime);
}

function contextOf(width: number, height: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: true });
}

/** Yields one macrotask slice so large multi-megapixel image decodes never freeze UI input. */
const yieldTurn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** Reads a picture into pixels that are not larger than `longest`. */
export async function decodeImageBytes(
  source: Uint8Array,
  name: string,
  longest = EDIT_EDGE,
  /** Which of the pictures of the file, where it has several. */
  part = 0,
): Promise<DecodedBitmap> {
  const frames = await framesOf(source, name);
  const at = frames?.[part] ? part : 0;
  const frame = frames?.[at];
  const place =
    frames && frames.length > 1
      ? { part: at, among: frames.map(({ width, height }) => ({ width, height })) }
      : {};
  const { bytes, mime } = frame ? fileOf(frame) : { bytes: source, mime: mimeOf(name) };
  if (contextOf(1, 1)) {
    if (bytes.byteLength > 256 * 1024) await yieldTurn();
    const loaded = await loadedFrom(bytes, mime);
    if (loaded) {
      if (loaded.width * loaded.height > 2_000_000) await yieldTurn();
      const scale = Math.min(1, longest / Math.max(loaded.width, loaded.height));
      const width = Math.max(1, Math.round(loaded.width * scale));
      const height = Math.max(1, Math.round(loaded.height * scale));
      const context = contextOf(width, height);
      if (context) {
        context.drawImage(loaded.source, 0, 0, width, height);
        const { data } = context.getImageData(0, 0, width, height);
        const whole = { width: loaded.width, height: loaded.height, source: loaded.source };
        return { width, height, pixels: new Uint8ClampedArray(data), whole, ...place };
      }
    }
  }
  const plain = await decodePng(bytes);
  if (!plain) throw new Error('This picture cannot be read.');
  return { ...plain, ...place };
}

/** Generates small data-URL preview thumbnails of a bitmap for the filter preset gallery. */
export function makeTinyBitmap(source: DecodedBitmap, maxEdge = 92): DecodedBitmap {
  const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * scale));
  const height = Math.max(1, Math.round(source.height * scale));
  if (width === source.width && height === source.height) return source;
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(source.height - 1, Math.floor((y / height) * source.height));
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(source.width - 1, Math.floor((x / width) * source.width));
      const srcIdx = (sy * source.width + sx) * 4;
      const dstIdx = (y * width + x) * 4;
      out[dstIdx] = source.pixels[srcIdx] ?? 0;
      out[dstIdx + 1] = source.pixels[srcIdx + 1] ?? 0;
      out[dstIdx + 2] = source.pixels[srcIdx + 2] ?? 0;
      out[dstIdx + 3] = source.pixels[srcIdx + 3] ?? 255;
    }
  }
  return { width, height, pixels: out };
}
