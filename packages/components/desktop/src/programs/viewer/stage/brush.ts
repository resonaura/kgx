/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupPoint } from '../types.js';

/** A tool of a program around the stage, that takes the pointer from everything on the picture. */
export interface StageBrush {
  /** How wide it paints on the screen. 0 only points at one place. */
  readonly size: number;
  /** The way it went, 0..1 of what is seen, and half of its width in parts of what is seen. */
  readonly use: (line: readonly MarkupPoint[], reach: number) => void;
}

/** Shows where the brush went, until what is under it has changed. */
export function drawBrush(
  ctx: CanvasRenderingContext2D,
  line: readonly MarkupPoint[],
  size: number,
  width: number,
  height: number,
): void {
  const [first, ...rest] = line;
  if (!first) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [grow, ink] of [
    [2, 'rgba(0, 0, 0, 0.3)'],
    [0, 'rgba(255, 255, 255, 0.42)'],
  ] as const) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = size + grow;
    ctx.beginPath();
    ctx.moveTo(first.x * width, first.y * height);
    // A line of no length has no round ends in every canvas.
    if (rest.length === 0) ctx.lineTo(first.x * width + 0.01, first.y * height);
    for (const { x, y } of rest) ctx.lineTo(x * width, y * height);
    ctx.stroke();
  }
  ctx.restore();
}
