/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Pure Canvas2D vector geometry paths for worldwide highway shield silhouettes & emblems. */

export function drawMapleLeaf(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number): void {
  ctx.beginPath();
  ctx.moveTo(cx, cy - 3.6 * s);
  ctx.lineTo(cx + 0.9 * s, cy - 1.5 * s);
  ctx.lineTo(cx + 2.8 * s, cy - 1.9 * s);
  ctx.lineTo(cx + 2.1 * s, cy - 0.1 * s);
  ctx.lineTo(cx + 3.2 * s, cy + 0.6 * s);
  ctx.lineTo(cx + 1.3 * s, cy + 1.6 * s);
  ctx.lineTo(cx + 0.35 * s, cy + 1.5 * s);
  ctx.lineTo(cx + 0.35 * s, cy + 2.8 * s);
  ctx.lineTo(cx - 0.35 * s, cy + 2.8 * s);
  ctx.lineTo(cx - 0.35 * s, cy + 1.5 * s);
  ctx.lineTo(cx - 1.3 * s, cy + 1.6 * s);
  ctx.lineTo(cx - 3.2 * s, cy + 0.6 * s);
  ctx.lineTo(cx - 2.1 * s, cy - 0.1 * s);
  ctx.lineTo(cx - 2.8 * s, cy - 1.9 * s);
  ctx.lineTo(cx - 0.9 * s, cy - 1.5 * s);
  ctx.closePath();
  ctx.fill();
}

export function drawCrestPath(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.beginPath();
  ctx.moveTo(2, 1.5);
  ctx.quadraticCurveTo(w * 0.25, 0.5, w * 0.5, 2.2);
  ctx.quadraticCurveTo(w * 0.75, 0.5, w - 2, 1.5);
  ctx.lineTo(w - 1, h * 0.55);
  ctx.quadraticCurveTo(w - 1, h - 2.8, w * 0.5, h - 1);
  ctx.quadraticCurveTo(1, h - 2.8, 1, h * 0.55);
  ctx.closePath();
}

export function drawAutobahnHex(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const m = 1;
  ctx.beginPath();
  ctx.moveTo(m + 3.2, m);
  ctx.lineTo(w - m - 3.2, m);
  ctx.lineTo(w - m, h * 0.5);
  ctx.lineTo(w - m - 3.2, h - m);
  ctx.lineTo(m + 3.2, h - m);
  ctx.lineTo(m, h * 0.5);
  ctx.closePath();
}

export function drawOctagon(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const c = 3.5;
  ctx.beginPath();
  ctx.moveTo(1 + c, 1);
  ctx.lineTo(w - 1 - c, 1);
  ctx.lineTo(w - 1, 1 + c);
  ctx.lineTo(w - 1, h - 1 - c);
  ctx.lineTo(w - 1 - c, h - 1);
  ctx.lineTo(1 + c, h - 1);
  ctx.lineTo(1, h - 1 - c);
  ctx.lineTo(1, 1 + c);
  ctx.closePath();
}

export function drawInvertedTriangle(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.beginPath();
  ctx.moveTo(3, 1.5);
  ctx.lineTo(w - 3, 1.5);
  ctx.quadraticCurveTo(w - 1, 1.5, w - 2.2, 4.2);
  ctx.lineTo(w * 0.5 + 2, h - 2.4);
  ctx.quadraticCurveTo(w * 0.5, h - 0.8, w * 0.5 - 2, h - 2.4);
  ctx.lineTo(2.2, 4.2);
  ctx.quadraticCurveTo(1, 1.5, 3, 1.5);
  ctx.closePath();
}

export function drawRoundedBadge(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  radius: number,
  fill: string,
  stroke: string,
  insetStroke?: string,
): void {
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(0.75, 0.75, w - 1.5, h - 1.5, radius);
  ctx.fill();
  ctx.stroke();
  if (insetStroke) {
    ctx.strokeStyle = insetStroke;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.roundRect(2.1, 2.1, w - 4.2, h - 4.2, Math.max(1.5, radius - 1.2));
    ctx.stroke();
  }
}
