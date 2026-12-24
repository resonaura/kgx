/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { RasterDecoder } from './node/decode.js';
import { straightToPremultipliedRgba } from './node/png.js';

/** The engine looks at no more than this many pixels a side. */
const LONGEST = 512;

/** An SVG without a size of its own is drawn as large as the engine can use it. */
function fit(width: number, height: number, vector: boolean): readonly [number, number] {
  const longest = Math.max(width, height);
  const scale = vector ? LONGEST / longest : Math.min(1, LONGEST / longest);
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/** Reads SVG, JPEG, WebP, AVIF and ICO with Skia (`@napi-rs/canvas`, an optional peer). */
export const decodeWithCanvas: RasterDecoder = async (bytes, mime) => {
  const image = await loadImage(Buffer.from(bytes)).catch(() => null);
  if (!image || image.width <= 0 || image.height <= 0) return null;
  const [width, height] = fit(image.width, image.height, mime === 'image/svg+xml');
  const canvas = createCanvas(width, height);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  return { width, height, rgba: straightToPremultipliedRgba(data) };
};
