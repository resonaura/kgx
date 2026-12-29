/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MarkupFont, MarkupItem, MarkupPoint, Quad, TextMark } from '../pdf/types.js';

type Callout = Extract<MarkupItem, { kind: 'callout' }>;
type Loupe = Extract<MarkupItem, { kind: 'loupe' }>;

const FAMILIES: Readonly<Record<MarkupFont, string>> = {
  sans: '"Inter", system-ui, sans-serif',
  serif: '"Source Serif 4", Georgia, serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

export type TextFace = Pick<Extract<MarkupItem, { kind: 'text' }>, 'font' | 'bold' | 'italic'>;

export function fontOf({ font, bold, italic }: TextFace, size: number): string {
  return `${italic ? 'italic ' : ''}${bold === false ? 400 : 600} ${size}px ${FAMILIES[font ?? 'sans']}`;
}

/** Corners of the outline of a bubble: its box, with the tail let into the nearest side. */
export function calloutPoints({
  x,
  y,
  width,
  height,
  tailX,
  tailY,
}: Pick<Callout, 'x' | 'y' | 'width' | 'height' | 'tailX' | 'tailY'>): readonly MarkupPoint[] {
  const left = Math.min(x, x + width);
  const top = Math.min(y, y + height);
  const wide = Math.abs(width);
  const high = Math.abs(height);
  const [right, bottom] = [left + wide, top + high];
  const tail = { x: tailX, y: tailY };
  const across = (tailX - left - wide / 2) / (wide || 1);
  const down = (tailY - top - high / 2) / (high || 1);
  const base = (start: number, size: number, at: number): readonly [number, number] => {
    const middle = Math.max(start + size * 0.2, Math.min(start + size * 0.8, at));
    return [middle - size * 0.09, middle + size * 0.09];
  };
  const corners = [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
  if (Math.abs(across) <= 0.5 && Math.abs(down) <= 0.5) return corners;
  if (Math.abs(down) >= Math.abs(across)) {
    const [a, b] = base(left, wide, tailX);
    return down < 0
      ? corners.toSpliced(1, 0, { x: a, y: top }, tail, { x: b, y: top })
      : corners.toSpliced(3, 0, { x: b, y: bottom }, tail, { x: a, y: bottom });
  }
  const [a, b] = base(top, high, tailY);
  return across > 0
    ? corners.toSpliced(2, 0, { x: right, y: a }, tail, { x: right, y: b })
    : [...corners, { x: left, y: b }, tail, { x: left, y: a }];
}

export function drawCallout(
  ctx: CanvasRenderingContext2D,
  item: Callout,
  width: number,
  height: number,
): void {
  ctx.beginPath();
  for (const { x, y } of calloutPoints(item)) ctx.lineTo(x * width, y * height);
  ctx.closePath();
  if (item.fill) {
    ctx.fillStyle = item.fill;
    ctx.fill();
  }
  ctx.stroke();
}

/** Glass over the picture: what was drawn so far, larger, in a ring. */
export function drawLoupe(
  ctx: CanvasRenderingContext2D,
  item: Loupe,
  width: number,
  height: number,
): void {
  const radius = item.radius * Math.min(width, height);
  const [cx, cy] = [item.x * width, item.y * height];
  // The canvas has more pixels than it has points.
  const { a, d, e, f } = ctx.getTransform();
  const [rx, ry] = [radius / item.zoom, radius / item.zoom];
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(
    ctx.canvas,
    (cx - rx) * a + e,
    (cy - ry) * d + f,
    rx * 2 * a,
    ry * 2 * d,
    cx - radius,
    cy - radius,
    radius * 2,
    radius * 2,
  );
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
}

/** The line under words or through them, in the size of the page, and how thick it is. */
export function lineOnWords(
  [a, b, c, d]: Quad,
  style: Exclude<TextMark, 'highlight'>,
  width: number,
  height: number,
): { readonly from: MarkupPoint; readonly to: MarkupPoint; readonly high: number } {
  const part = style === 'underline' ? 0.93 : 0.55;
  const on = (top: MarkupPoint, low: MarkupPoint): MarkupPoint => ({
    x: (top.x + (low.x - top.x) * part) * width,
    y: (top.y + (low.y - top.y) * part) * height,
  });
  const tall = Math.hypot((d.x - a.x) * width, (d.y - a.y) * height);
  return { from: on(a, d), to: on(b, c), high: Math.max(0.6, tall * 0.07) };
}

export function drawMark(
  ctx: CanvasRenderingContext2D,
  { quads, style }: Extract<MarkupItem, { kind: 'mark' }>,
  width: number,
  height: number,
): void {
  if (style === 'highlight') ctx.globalCompositeOperation = 'multiply';
  for (const quad of quads) {
    ctx.beginPath();
    if (style === 'highlight') {
      for (const { x, y } of quad) ctx.lineTo(x * width, y * height);
      ctx.closePath();
      ctx.fill();
      continue;
    }
    const { from, to, high } = lineOnWords(quad, style, width, height);
    ctx.lineWidth = high;
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }
}
