/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { base64ToBytes } from './types.js';

/** The picture in a format of the canvas. Null when the host cannot write that one. */
export function canvasBytes(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Uint8Array | null {
  const head = `data:${mime};base64,`;
  // One that does not know the format answers with a PNG.
  const url = canvas.toDataURL(mime, quality);
  return url.startsWith(head) ? base64ToBytes(url.slice(head.length)) : null;
}
