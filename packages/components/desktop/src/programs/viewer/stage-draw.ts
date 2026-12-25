/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { GradedResult } from './image-ops.js';
import { renderMarkupLayer } from './markup.js';
import { renderPdfPageContent } from './pdf/content.js';
import { effectivePageSize } from './pdf/types.js';
import { nextMarkupId, type ViewerState } from './session.js';
import type { MarkupItem, MarkupPoint } from './types.js';

export function stageNaturalSize(state: ViewerState): {
  readonly width: number;
  readonly height: number;
} {
  if (state.kind === 'image' && state.bitmap) {
    const rot = state.photoEdit.transform.rotation;
    const swapped = rot === 90 || rot === 270;
    const fullW = swapped ? state.bitmap.height : state.bitmap.width;
    const fullH = swapped ? state.bitmap.width : state.bitmap.height;
    const crop = !state.cropping ? state.photoEdit.transform.crop : null;
    return {
      width: Math.max(1, Math.round(crop ? fullW * crop.width : fullW)),
      height: Math.max(1, Math.round(crop ? fullH * crop.height : fullH)),
    };
  }
  if (state.kind === 'pdf' && state.pdf) {
    const page = state.pdf.pages[state.pageIndex];
    if (page) return effectivePageSize(page);
  }
  if (state.kind === 'video') {
    return { width: state.clip?.width ?? 960, height: state.clip?.height ?? 540 };
  }
  return { width: 600, height: 420 };
}

export function createMarkupDraft(state: ViewerState, pt: MarkupPoint): MarkupItem | null {
  const { tool, color, strokeWidth, opacity, filled } = state.markupStyle;
  if (tool === 'select' || tool === 'text' || tool === 'note' || tool === 'signature') {
    return null;
  }
  const id = nextMarkupId();
  if (tool === 'pen' || tool === 'highlighter') {
    return { id, kind: tool, points: [pt], color, strokeWidth, opacity };
  }
  if (tool === 'line' || tool === 'arrow') {
    return { id, kind: tool, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, color, strokeWidth, opacity };
  }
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
  };
}

export function extendMarkupDraft(
  draft: MarkupItem,
  start: MarkupPoint,
  pt: MarkupPoint,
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
  return draft;
}

/** Paints the active image (graded, cropped, split-compared, annotated) or PDF page onto a 2D canvas. */
export function paintStageCanvas(
  ctx: CanvasRenderingContext2D,
  state: ViewerState,
  gradedPhoto: GradedResult | null,
  liveDraft: MarkupItem | null,
  displayW: number,
  displayH: number,
  scale: number,
): void {
  ctx.clearRect(0, 0, displayW, displayH);

  if (state.kind === 'image' && state.bitmap && gradedPhoto) {
    const drawBitmap = (pixels: Uint8ClampedArray): void => {
      const off = document.createElement('canvas');
      off.width = state.bitmap!.width;
      off.height = state.bitmap!.height;
      const oCtx = off.getContext('2d');
      if (!oCtx) return;
      const imgData = oCtx.createImageData(off.width, off.height);
      imgData.data.set(pixels);
      oCtx.putImageData(imgData, 0, 0);

      const { rotation, flipH, flipV, straighten, crop } = state.photoEdit.transform;
      const swapped = rotation === 90 || rotation === 270;
      const fullW = swapped ? off.height : off.width;
      const fullH = swapped ? off.width : off.height;
      const tf = document.createElement('canvas');
      tf.width = fullW;
      tf.height = fullH;
      const tCtx = tf.getContext('2d');
      if (!tCtx) return;
      tCtx.translate(fullW / 2, fullH / 2);
      tCtx.rotate(((rotation + straighten) * Math.PI) / 180);
      if (Math.abs(straighten) > 0.1) {
        const rad = (Math.abs(straighten) * Math.PI) / 180;
        const fillScale =
          Math.cos(rad) + Math.sin(rad) * Math.max(off.width / off.height, off.height / off.width);
        tCtx.scale(fillScale, fillScale);
      }
      tCtx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
      tCtx.drawImage(off, -off.width / 2, -off.height / 2);

      const activeCrop = !state.cropping ? crop : null;
      const sx = activeCrop ? activeCrop.x * fullW : 0;
      const sy = activeCrop ? activeCrop.y * fullH : 0;
      const sw = activeCrop ? activeCrop.width * fullW : fullW;
      const sh = activeCrop ? activeCrop.height * fullH : fullH;
      ctx.drawImage(tf, sx, sy, sw, sh, 0, 0, displayW, displayH);
    };

    if (typeof document !== 'undefined') {
      drawBitmap(gradedPhoto.pixels);
      if (state.comparing) {
        const splitX = Math.round(state.splitPos * displayW);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, splitX, displayH);
        ctx.clip();
        drawBitmap(state.bitmap.pixels);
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

    const allMarkup = liveDraft ? [...state.photoEdit.markup, liveDraft] : state.photoEdit.markup;
    renderMarkupLayer(ctx, allMarkup, displayW, displayH, { selectedId: state.selectedMarkupId });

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
      renderPdfPageContent(ctx, page, scale);
      const pageHits = state.pdfMatches.filter((m) => m.pageIndex === state.pageIndex);
      const activeHit = state.pdfMatches[state.pdfMatchIndex];
      for (const hit of pageHits) {
        const isCurrent = hit === activeHit;
        ctx.save();
        ctx.fillStyle = isCurrent ? 'rgba(255, 149, 0, 0.45)' : 'rgba(255, 214, 10, 0.35)';
        ctx.fillRect(
          hit.span.x * scale - 2,
          hit.span.y * scale - 1,
          hit.span.width * scale + 4,
          hit.span.height * scale + 2,
        );
        ctx.restore();
      }
      const allMarkup = liveDraft ? [...page.markup, liveDraft] : page.markup;
      renderMarkupLayer(ctx, allMarkup, displayW, displayH, { selectedId: state.selectedMarkupId });
    }
  }
}
