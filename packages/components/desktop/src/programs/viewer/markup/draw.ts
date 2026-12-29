/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { handlesOf } from './handles.js';
import { drawCallout, drawLoupe, drawMark, fontOf } from './shapes.js';
import type { MarkupItem, MarkupPoint, Quad } from '../types.js';

export interface MarkupRenderOptions {
  readonly selectedId?: string | null;
  readonly exporting?: boolean;
  /** The size of one unit of the widths and letters of markup. On a page of a PDF it is a point. */
  readonly unit?: number;
}

export interface MarkupBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function markupBoundsOf(item: MarkupItem): MarkupBounds {
  switch (item.kind) {
    case 'pen':
    case 'highlighter': {
      let minX = 1;
      let minY = 1;
      let maxX = 0;
      let maxY = 0;
      for (const pt of item.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      return {
        x: Math.max(0, minX - 0.015),
        y: Math.max(0, minY - 0.015),
        width: Math.max(0.03, maxX - minX + 0.03),
        height: Math.max(0.03, maxY - minY + 0.03),
      };
    }
    case 'mark': {
      const points = item.quads.flat();
      const [left, top] = [
        Math.min(...points.map(({ x }) => x)),
        Math.min(...points.map(({ y }) => y)),
      ];
      return {
        x: left,
        y: top,
        width: Math.max(...points.map(({ x }) => x)) - left,
        height: Math.max(...points.map(({ y }) => y)) - top,
      };
    }
    case 'rect':
    case 'ellipse':
    case 'redact':
    case 'callout':
    case 'signature': {
      const x = Math.min(item.x, item.x + item.width);
      const y = Math.min(item.y, item.y + item.height);
      return { x, y, width: Math.abs(item.width), height: Math.abs(item.height) };
    }
    case 'line':
    case 'arrow': {
      const x = Math.min(item.x1, item.x2);
      const y = Math.min(item.y1, item.y2);
      return {
        x: x - 0.015,
        y: y - 0.015,
        width: Math.max(0.03, Math.abs(item.x2 - item.x1) + 0.03),
        height: Math.max(0.03, Math.abs(item.y2 - item.y1) + 0.03),
      };
    }
    case 'text': {
      const lines = item.text.split('\n');
      const longest = Math.max(4, ...lines.map((l) => l.length));
      return {
        x: item.x - 0.01,
        y: item.y - 0.035,
        width: Math.min(0.6, longest * 0.014 + 0.04),
        height: Math.max(0.045, lines.length * 0.038),
      };
    }
    case 'loupe':
      return {
        x: item.x - item.radius,
        y: item.y - item.radius,
        width: item.radius * 2,
        height: item.radius * 2,
      };
    case 'note':
      return { x: item.x - 0.01, y: item.y - 0.01, width: 0.055, height: 0.055 };
  }
}

/** Between the lines of a mark there is the page, and not the mark. */
const onWords = (quads: readonly Quad[], nx: number, ny: number): boolean =>
  quads.some((quad) => {
    const [xs, ys] = [quad.map(({ x }) => x), quad.map(({ y }) => y)];
    return (
      nx >= Math.min(...xs) &&
      nx <= Math.max(...xs) &&
      ny >= Math.min(...ys) &&
      ny <= Math.max(...ys)
    );
  });

export function hitTestMarkup(
  items: readonly MarkupItem[],
  nx: number,
  ny: number,
): MarkupItem | null {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i]!;
    if (item.kind === 'mark') {
      if (onWords(item.quads, nx, ny)) return item;
      continue;
    }
    const b = markupBoundsOf(item);
    if (nx >= b.x && nx <= b.x + b.width && ny >= b.y && ny <= b.y + b.height) return item;
  }
  return null;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

export function moveMarkupItem(item: MarkupItem, dx: number, dy: number): MarkupItem {
  switch (item.kind) {
    case 'pen':
    case 'highlighter':
      return {
        ...item,
        points: item.points.map((pt) => ({ x: clamp01(pt.x + dx), y: clamp01(pt.y + dy) })),
      };
    case 'rect':
    case 'ellipse':
    case 'redact':
    case 'signature':
      return { ...item, x: clamp01(item.x + dx), y: clamp01(item.y + dy) };
    case 'line':
    case 'arrow':
      return {
        ...item,
        x1: clamp01(item.x1 + dx),
        y1: clamp01(item.y1 + dy),
        x2: clamp01(item.x2 + dx),
        y2: clamp01(item.y2 + dy),
      };
    case 'callout':
      return {
        ...item,
        x: clamp01(item.x + dx),
        y: clamp01(item.y + dy),
        tailX: item.tailX + dx,
        tailY: item.tailY + dy,
      };
    case 'mark':
      return item;
    case 'text':
    case 'note':
    case 'loupe':
      return { ...item, x: clamp01(item.x + dx), y: clamp01(item.y + dy) };
  }
}

function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  points: readonly MarkupPoint[],
  offsetX: number,
  offsetY: number,
  scaleX: number,
  scaleY: number,
): void {
  if (points.length === 0) return;
  const px = (pt: MarkupPoint): number => offsetX + pt.x * scaleX;
  const py = (pt: MarkupPoint): number => offsetY + pt.y * scaleY;
  ctx.beginPath();
  if (points.length === 1) {
    const p = points[0]!;
    ctx.arc(px(p), py(p), Math.max(1, ctx.lineWidth / 2), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const p0 = points[0]!;
  ctx.moveTo(px(p0), py(p0));
  for (let i = 1; i < points.length - 1; i += 1) {
    const cur = points[i]!;
    const next = points[i + 1]!;
    const mx = (px(cur) + px(next)) * 0.5;
    const my = (py(cur) + py(next)) * 0.5;
    ctx.quadraticCurveTo(px(cur), py(cur), mx, my);
  }
  const last = points[points.length - 1]!;
  ctx.lineTo(px(last), py(last));
  ctx.stroke();
}

/** Draws all vector markup annotations onto a 2D canvas of size `width x height`. */
export function renderMarkupLayer(
  ctx: CanvasRenderingContext2D,
  items: readonly MarkupItem[],
  width: number,
  height: number,
  options: MarkupRenderOptions = {},
): void {
  if (items.length === 0) return;
  const unit = options.unit ?? Math.min(width, height) / 600;
  const strokePx = (w: number): number => Math.max(0.5, w * unit);

  for (const item of items) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.05, Math.min(1, item.opacity));
    ctx.strokeStyle = item.color;
    ctx.fillStyle = item.color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (item.kind === 'pen') {
      ctx.lineWidth = strokePx(item.strokeWidth);
      drawSmoothStroke(ctx, item.points, 0, 0, width, height);
    } else if (item.kind === 'mark') {
      drawMark(ctx, item, width, height);
    } else if (item.kind === 'highlighter') {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = Math.min(0.42, item.opacity * 0.42);
      ctx.lineWidth = strokePx(Math.max(8, item.strokeWidth * 3));
      drawSmoothStroke(ctx, item.points, 0, 0, width, height);
    } else if (item.kind === 'rect') {
      const rx = Math.min(item.x, item.x + item.width) * width;
      const ry = Math.min(item.y, item.y + item.height) * height;
      const rw = Math.abs(item.width) * width;
      const rh = Math.abs(item.height) * height;
      ctx.lineWidth = strokePx(item.strokeWidth);
      if (item.fill) {
        ctx.fillStyle = item.fill;
        ctx.fillRect(rx, ry, rw, rh);
      } else if (item.filled) {
        ctx.save();
        ctx.globalAlpha = item.opacity * 0.25;
        ctx.fillRect(rx, ry, rw, rh);
        ctx.restore();
      }
      ctx.strokeRect(rx, ry, rw, rh);
    } else if (item.kind === 'redact') {
      const rx = Math.min(item.x, item.x + item.width) * width;
      const ry = Math.min(item.y, item.y + item.height) * height;
      const rw = Math.abs(item.width) * width;
      const rh = Math.abs(item.height) * height;
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#0e0e12';
      ctx.fillRect(rx, ry, rw, rh);
      if (!options.exporting) {
        ctx.strokeStyle = 'rgba(255, 82, 82, 0.78)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(rx, ry, rw, rh);
      }
    } else if (item.kind === 'ellipse') {
      const cx = (item.x + item.width * 0.5) * width;
      const cy = (item.y + item.height * 0.5) * height;
      const rx = Math.max(1, Math.abs(item.width) * width * 0.5);
      const ry = Math.max(1, Math.abs(item.height) * height * 0.5);
      ctx.lineWidth = strokePx(item.strokeWidth);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (item.fill) {
        ctx.fillStyle = item.fill;
        ctx.fill();
      } else if (item.filled) {
        ctx.save();
        ctx.globalAlpha = item.opacity * 0.25;
        ctx.fill();
        ctx.restore();
      }
      ctx.stroke();
    } else if (item.kind === 'line' || item.kind === 'arrow') {
      const x1 = item.x1 * width;
      const y1 = item.y1 * height;
      const x2 = item.x2 * width;
      const y2 = item.y2 * height;
      ctx.lineWidth = strokePx(item.strokeWidth);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (item.kind === 'arrow') {
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const head = Math.max(10 * unit, ctx.lineWidth * 4);
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(angle - 0.42), y2 - head * Math.sin(angle - 0.42));
        ctx.lineTo(x2 - head * Math.cos(angle + 0.42), y2 - head * Math.sin(angle + 0.42));
        ctx.closePath();
        ctx.fill();
      }
    } else if (item.kind === 'callout') {
      ctx.lineWidth = strokePx(item.strokeWidth);
      drawCallout(ctx, item, width, height);
    } else if (item.kind === 'loupe') {
      ctx.lineWidth = strokePx(item.strokeWidth);
      drawLoupe(ctx, item, width, height);
    } else if (item.kind === 'text') {
      const tx = item.x * width;
      const ty = item.y * height;
      const fontSize = Math.max(1, item.fontSize * unit);
      ctx.font = fontOf(item, fontSize);
      const lines = item.text.split('\n');
      const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const lineH = fontSize * 1.28;
      if (item.background) {
        ctx.save();
        ctx.fillStyle = item.background;
        ctx.beginPath();
        ctx.roundRect(
          tx - fontSize * 0.4,
          ty - fontSize * 1.1,
          maxW + fontSize * 0.8,
          lines.length * lineH + fontSize * 0.3,
          fontSize * 0.3,
        );
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = item.color;
      const align = item.align ?? 'left';
      const part = align === 'left' ? 0 : align === 'center' ? 0.5 : 1;
      ctx.textAlign = align;
      lines.forEach((line, idx) => ctx.fillText(line, tx + maxW * part, ty + idx * lineH));
    } else if (item.kind === 'note') {
      const box = 24;
      ctx.save();
      ctx.translate(item.x * width, item.y * height);
      ctx.scale(unit, unit);
      ctx.shadowColor = 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = 8 * unit;
      ctx.shadowOffsetY = 2 * unit;
      ctx.fillStyle = '#ffd644';
      ctx.beginPath();
      ctx.roundRect(0, 0, box, box, 5);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#c49312';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#5c4305';
      ctx.fillRect(4, box * 0.32, box - 8, 1.8);
      ctx.fillRect(4, box * 0.54, box - 10, 1.8);
      if (item.text.trim()) {
        const label = item.text.length > 36 ? item.text.slice(0, 35) + '…' : item.text;
        ctx.font = '500 11px system-ui, sans-serif';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(255, 244, 196, 0.96)';
        ctx.beginPath();
        ctx.roundRect(box + 6, 0, tw + 14, box, 6);
        ctx.fill();
        ctx.strokeStyle = 'rgba(196, 147, 18, 0.5)';
        ctx.stroke();
        ctx.fillStyle = '#2b2004';
        ctx.fillText(label, box + 13, box * 0.64);
      }
      ctx.restore();
    } else if (item.kind === 'signature') {
      const ox = item.x * width;
      const oy = item.y * height;
      const sw = item.width * width;
      const sh = item.height * height;
      if (item.filled) {
        ctx.beginPath();
        for (const stroke of item.strokes) {
          stroke.forEach(({ x, y }, at) => {
            if (at === 0) ctx.moveTo(ox + x * sw, oy + y * sh);
            else ctx.lineTo(ox + x * sw, oy + y * sh);
          });
          ctx.closePath();
        }
        ctx.fill('evenodd');
      }
      ctx.lineWidth = strokePx(Math.max(1.8, item.strokeWidth));
      for (const stroke of item.filled ? [] : item.strokes) {
        drawSmoothStroke(ctx, stroke, ox, oy, sw, sh);
      }
    }

    if (options.selectedId === item.id && !options.exporting) {
      const b = markupBoundsOf(item);
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#0a84ff';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      const handles = handlesOf(item, width / height);
      if (item.kind !== 'line' && item.kind !== 'arrow')
        ctx.strokeRect(b.x * width, b.y * height, b.width * width, b.height * height);
      ctx.setLineDash([]);
      for (const { id, x, y } of handles) {
        ctx.beginPath();
        ctx.arc(x * width, y * height, 4.5, 0, Math.PI * 2);
        // The tail and the strength of a loupe are not the size of a mark.
        ctx.fillStyle = id === 'tail' || id === 'zoom' ? '#30d158' : '#0a84ff';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }
}
