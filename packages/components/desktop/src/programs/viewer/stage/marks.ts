/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { turnedPhoto } from '../image-ops.js';
import { placeOnPicture } from '../select/place.js';
import type { PickState } from '../session-state.js';
import type { ImageTransform, MarkupPoint, Quad } from '../types.js';

/** Seen on any picture: dark, and light in its gaps. */
function strokeDashed(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
  ctx.stroke();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}

/** The line that is drawn around a part of the picture now. */
export function drawLine(
  ctx: CanvasRenderingContext2D,
  line: readonly MarkupPoint[],
  width: number,
  height: number,
): void {
  ctx.beginPath();
  for (const { x, y } of line) ctx.lineTo(x * width, y * height);
  ctx.closePath();
  strokeDashed(ctx);
}

/** The words that are chosen. The letters stay as dark as they are. */
export function drawWords(
  ctx: CanvasRenderingContext2D,
  quads: readonly Quad[],
  width: number,
  height: number,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = '#a8d1ff';
  for (const quad of quads) {
    ctx.beginPath();
    for (const { x, y } of quad) ctx.lineTo(x * width, y * height);
    ctx.fill();
  }
  ctx.restore();
}

/** What is chosen: a colour over it while it is pulled at, and a line around it after that. */
export function drawPick(
  ctx: CanvasRenderingContext2D,
  { mask, outline, loose }: PickState,
  size: { readonly width: number; readonly height: number },
  transform: ImageTransform,
  width: number,
  height: number,
): void {
  if (!loose) {
    const place = placeOnPicture(size, transform);
    ctx.beginPath();
    for (const [from, to] of outline) {
      const [a, b] = [place(from), place(to)];
      ctx.moveTo(a.x * width, a.y * height);
      ctx.lineTo(b.x * width, b.y * height);
    }
    strokeDashed(ctx);
    return;
  }
  const pixels = new Uint8ClampedArray(mask.data.length * 4);
  mask.data.forEach((value, at) => {
    if (value > 0) pixels.set([255, 45, 85, value * 0.55], at * 4);
  });
  const veil = turnedPhoto(mask, pixels, transform);
  if (!veil) return;
  const { x, y, width: w, height: h } = transform.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  ctx.drawImage(
    veil,
    ...([x * veil.width, y * veil.height, w * veil.width, h * veil.height] as const),
    ...([0, 0, width, height] as const),
  );
}
