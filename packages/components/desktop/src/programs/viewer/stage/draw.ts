/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { turnedPhoto, type GradedResult } from '../image-ops.js';
import { croppedFrom, mapMarkup } from '../markup/map.js';
import { renderMarkupLayer } from '../markup/draw.js';
import type { Paper } from '../pdf/paper.js';
import { effectivePageSize, type PdfPageModel } from '../pdf/types.js';
import { isGraded } from '../presets.js';
import { isPickTool } from '../select/tools.js';
import { nextMarkupId, type ViewerState } from '../session.js';
import { drawBrush } from './brush.js';
import { drawPick, drawLine, drawWords } from './marks.js';
import type { MarkupItem, MarkupPoint, MarkupTool, RgbHistogram } from '../types.js';

export const EMPTY_HISTOGRAM: RgbHistogram = {
  r: new Uint32Array(256),
  g: new Uint32Array(256),
  b: new Uint32Array(256),
  luma: new Uint32Array(256),
  peak: 1,
};

/** Fast strided RGB histogram for unedited images (computed lazily only when Inspector opens). */
export function sampleHistogram(pixels: Uint8ClampedArray): RgbHistogram {
  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);
  const luma = new Uint32Array(256);
  let peak = 1;
  for (let i = 0; i < pixels.length; i += 16) {
    const rv = pixels[i] ?? 0;
    const gv = pixels[i + 1] ?? 0;
    const bv = pixels[i + 2] ?? 0;
    const lv = Math.min(255, Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv));
    const rc = (r[rv] = (r[rv] ?? 0) + 1);
    const gc = (g[gv] = (g[gv] ?? 0) + 1);
    const bc = (b[bv] = (b[bv] ?? 0) + 1);
    const lc = (luma[lv] = (luma[lv] ?? 0) + 1);
    if (rc > peak) peak = rc;
    if (gc > peak) peak = gc;
    if (bc > peak) peak = bc;
    if (lc > peak) peak = lc;
  }
  return { r, g, b, luma, peak };
}

export function stageNaturalSize(state: ViewerState): {
  readonly width: number;
  readonly height: number;
} {
  if (state.kind === 'image' && state.bitmap) {
    const { size } = state.photoEdit;
    const rot = state.photoEdit.transform.rotation;
    const swapped = rot === 90 || rot === 270;
    const { width, height } = state.bitmap.whole ?? state.bitmap;
    const fullW = swapped ? height : width;
    const fullH = swapped ? width : height;
    const crop = !state.cropping ? state.photoEdit.transform.crop : null;
    return {
      width: Math.max(1, Math.round((crop ? fullW * crop.width : fullW) * size.x)),
      height: Math.max(1, Math.round((crop ? fullH * crop.height : fullH) * size.y)),
    };
  }
  if (state.kind === 'pdf' && state.pdf) {
    const page = state.pdf.pages[state.pageIndex];
    if (page) return effectivePageSize(page);
  }
  if (state.kind === 'video') {
    return (
      state.videoSize ?? { width: state.clip?.width ?? 960, height: state.clip?.height ?? 540 }
    );
  }
  return { width: 600, height: 420 };
}

/** Tools that put something down at once, or take hold of what is there. */
const HELD: readonly MarkupTool[] = ['select', 'text', 'note', 'signature'];

export function createMarkupDraft(state: ViewerState, pt: MarkupPoint): MarkupItem | null {
  const { tool, color, strokeWidth, opacity, filled, fill } = state.markupStyle;
  if (isPickTool(tool) || HELD.some((one) => one === tool)) return null;
  const id = nextMarkupId();
  const inside = fill === null ? {} : { fill };
  if (tool === 'callout') {
    const box = { x: pt.x, y: pt.y, width: 0.001, height: 0.001, tailX: pt.x, tailY: pt.y };
    return { id, kind: tool, ...box, color, strokeWidth, opacity, ...inside };
  }
  if (tool === 'loupe') {
    return { id, kind: tool, x: pt.x, y: pt.y, radius: 0.03, zoom: 2, color, strokeWidth, opacity };
  }
  if (tool === 'sketch') return { id, kind: 'pen', points: [pt], color, strokeWidth, opacity };
  if (tool === 'pen' || tool === 'highlighter') {
    return { id, kind: tool, points: [pt], color, strokeWidth, opacity };
  }
  if (tool === 'line' || tool === 'arrow') {
    return { id, kind: tool, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, color, strokeWidth, opacity };
  }
  if (tool !== 'rect' && tool !== 'ellipse' && tool !== 'redact') return null;
  return {
    id,
    kind: tool,
    x: pt.x,
    y: pt.y,
    width: 0.001,
    height: 0.001,
    color,
    strokeWidth,
    opacity,
    filled,
    ...inside,
  };
}

export function extendMarkupDraft(
  draft: MarkupItem,
  start: MarkupPoint,
  pt: MarkupPoint,
  /** The width of the picture by its height. */
  aspect: number,
): MarkupItem {
  if (draft.kind === 'pen' || draft.kind === 'highlighter') {
    return { ...draft, points: [...draft.points, pt] };
  }
  if (draft.kind === 'line' || draft.kind === 'arrow') {
    return { ...draft, x2: pt.x, y2: pt.y };
  }
  if (draft.kind === 'rect' || draft.kind === 'ellipse' || draft.kind === 'redact') {
    return { ...draft, width: pt.x - start.x, height: pt.y - start.y };
  }
  if (draft.kind === 'callout') {
    const [width, height] = [pt.x - start.x, pt.y - start.y];
    const low = Math.max(start.y, pt.y);
    // The tail hangs below until it is pulled somewhere.
    const tailX = Math.min(start.x, pt.x) + Math.abs(width) * 0.2;
    return { ...draft, width, height, tailX, tailY: low + Math.abs(height) * 0.45 };
  }
  if (draft.kind === 'loupe') {
    const away = Math.hypot(pt.x - start.x, (pt.y - start.y) / aspect) / Math.min(1, 1 / aspect);
    return { ...draft, radius: Math.max(0.03, Math.min(0.5, away)) };
  }
  return draft;
}

/** What is drawn next lies on the page as it is in the file, in points, however it is turned. */
function onPage(ctx: CanvasRenderingContext2D, page: PdfPageModel, scale: number): void {
  const size = effectivePageSize(page);
  ctx.scale(scale, scale);
  ctx.translate(size.width / 2, size.height / 2);
  ctx.rotate((page.rotation * Math.PI) / 180);
  ctx.translate(-page.width / 2, -page.height / 2);
}

/** Paints the active image (graded, cropped, split-compared, annotated) or PDF page onto a 2D canvas. */
export function paintStageCanvas(
  ctx: CanvasRenderingContext2D,
  state: ViewerState,
  gradedPhoto: GradedResult | null,
  live: {
    readonly draft: MarkupItem | null;
    readonly line: readonly MarkupPoint[] | null;
    /** How wide the line is painted, when a brush draws it. */
    readonly brush?: number;
  },
  displayW: number,
  displayH: number,
  scale: number,
  paper: Paper | null,
): void {
  ctx.clearRect(0, 0, displayW, displayH);
  const { draft: liveDraft, line, brush } = live;

  if (state.kind === 'image' && state.bitmap && gradedPhoto) {
    const { bitmap, photoEdit } = state;
    const { transform } = photoEdit;
    const crop = state.cropping ? null : transform.crop;
    const plain = bitmap.whole?.source;
    const draw = (source: Uint8ClampedArray | CanvasImageSource): void => {
      const size = source instanceof Uint8ClampedArray ? bitmap : (bitmap.whole ?? bitmap);
      const straight =
        !transform.rotation &&
        !transform.flipH &&
        !transform.flipV &&
        !transform.straighten &&
        !transform.vertical &&
        !transform.horizontal;
      // The original can be tens of megapixels. Draw it directly, without a second full-size canvas.
      const direct = straight && !(source instanceof Uint8ClampedArray);
      const turned = direct ? null : turnedPhoto(size, source, transform);
      const photo = direct ? source : turned;
      if (!photo) return;
      const { x, y, width, height } = crop ?? { x: 0, y: 0, width: 1, height: 1 };
      const { width: wide, height: high } = turned ?? size;
      ctx.drawImage(
        photo,
        ...([x * wide, y * high, width * wide, height * high] as const),
        ...([0, 0, displayW, displayH] as const),
      );
    };

    if (typeof document !== 'undefined') {
      // One that is only turned or cut is shown as sharp as it is.
      draw(
        state.original || (plain && !isGraded(photoEdit))
          ? (plain ?? bitmap.pixels)
          : gradedPhoto.pixels,
      );
      if (state.comparing) {
        const splitX = Math.round(state.splitPos * displayW);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, splitX, displayH);
        ctx.clip();
        draw(plain ?? bitmap.pixels);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(splitX, 0);
        ctx.lineTo(splitX, displayH);
        ctx.stroke();
        ctx.fillStyle = 'rgba(20, 22, 28, 0.85)';
        ctx.beginPath();
        ctx.arc(splitX, displayH / 2, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    const own = state.cropping
      ? mapMarkup(photoEdit.markup, croppedFrom(transform.crop, null))
      : photoEdit.markup;
    const allMarkup = liveDraft ? [...own, liveDraft] : own;
    renderMarkupLayer(ctx, allMarkup, displayW, displayH, { selectedId: state.selectedMarkupId });
    if (state.pick && !state.cropping)
      drawPick(ctx, state.pick, bitmap, transform, displayW, displayH);
    if (line && brush !== undefined) {
      if (brush > 0) drawBrush(ctx, line, brush, displayW, displayH);
    } else if (line) drawLine(ctx, line, displayW, displayH);

    if (state.cropping) {
      const c = state.cropDraft;
      const cx = c.x * displayW;
      const cy = c.y * displayH;
      const cw = c.width * displayW;
      const ch = c.height * displayH;
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
      ctx.fillRect(0, 0, displayW, cy);
      ctx.fillRect(0, cy + ch, displayW, displayH - cy - ch);
      ctx.fillRect(0, cy, cx, ch);
      ctx.fillRect(cx + cw, cy, displayW - cx - cw, ch);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx, cy, cw, ch);
      ctx.lineWidth = 4;
      for (const [x, y, dx, dy] of [
        [cx, cy, 1, 1],
        [cx + cw, cy, -1, 1],
        [cx, cy + ch, 1, -1],
        [cx + cw, cy + ch, -1, -1],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(x + dx * 18, y);
        ctx.lineTo(x, y);
        ctx.lineTo(x, y + dy * 18);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1;
      for (let g = 1; g <= 2; g += 1) {
        ctx.beginPath();
        ctx.moveTo(cx + (cw * g) / 3, cy);
        ctx.lineTo(cx + (cw * g) / 3, cy + ch);
        ctx.moveTo(cx, cy + (ch * g) / 3);
        ctx.lineTo(cx + cw, cy + (ch * g) / 3);
        ctx.stroke();
      }
      ctx.restore();
    }
  } else if (state.kind === 'pdf' && state.pdf) {
    const page = state.pdf.pages[state.pageIndex];
    if (page) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, displayW, displayH);
      if (paper) ctx.drawImage(paper, 0, 0, displayW, displayH);
      const pageHits = state.pdfMatches.filter((m) => m.pageIndex === state.pageIndex);
      const activeHit = state.pdfMatches[state.pdfMatchIndex];
      ctx.save();
      onPage(ctx, page, scale);
      for (const hit of pageHits) {
        const isCurrent = hit === activeHit;
        ctx.save();
        ctx.fillStyle = isCurrent ? 'rgba(255, 149, 0, 0.45)' : 'rgba(255, 214, 10, 0.35)';
        ctx.fillRect(hit.span.x - 1, hit.span.y - 1, hit.span.width + 2, hit.span.height + 2);
        ctx.restore();
      }
      ctx.restore();
      const allMarkup = liveDraft ? [...page.markup, liveDraft] : page.markup;
      if (state.words?.page === page.id) drawWords(ctx, state.words.quads, displayW, displayH);
      renderMarkupLayer(ctx, allMarkup, displayW, displayH, {
        selectedId: state.selectedMarkupId,
        unit: scale,
      });
    }
  }
}
