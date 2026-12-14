/* SPDX-License-Identifier: Apache-2.0. */
import { installImageSampler, type ImageSampler } from './backend.js';

/** Optional Skia peer is loaded only when image contrast sampling is requested. */
export const NODE_IMAGE_SAMPLER: ImageSampler = async (source) => {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas');
  const decoded = await loadImage(source);
  const scale = Math.min(1, 64 / Math.max(decoded.width, decoded.height));
  const width = Math.max(1, Math.round(decoded.width * scale));
  const height = Math.max(1, Math.round(decoded.height * scale));
  const context = createCanvas(width, height).getContext('2d');
  context.drawImage(decoded, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  return {
    width,
    height,
    sourceWidth: decoded.width,
    sourceHeight: decoded.height,
    pixels: new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength),
    format: 'rgba',
  };
};

installImageSampler(NODE_IMAGE_SAMPLER);
