/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { tokenizePdfStream, type PdfStreamToken } from './tokenize.js';
import { effectivePageSize, type PdfPageModel, type PdfTextSpan } from './types.js';

type Token = PdfStreamToken;

interface GState {
  fill: string;
  stroke: string;
  lineWidth: number;
  fillAlpha: number;
  strokeAlpha: number;
  fontName: string;
  fontSize: number;
  leading: number;
}

const DEFAULT_STATE: GState = {
  fill: '#141418',
  stroke: '#141418',
  lineWidth: 1,
  fillAlpha: 1,
  strokeAlpha: 1,
  fontName: 'F1',
  fontSize: 12,
  leading: 14,
};

function cssFont(name: string, size: number): string {
  const upper = name.toUpperCase();
  const bold = upper.includes('BOLD') || upper === 'F2' || upper.includes('-B') ? '700 ' : '';
  const italic =
    upper.includes('OBLIQUE') || upper.includes('ITALIC') || upper === 'F5' ? 'italic ' : '';
  const family =
    upper.includes('COURIER') || upper === 'F3' || upper.includes('MONO')
      ? 'ui-monospace, SFMono-Regular, Menlo, monospace'
      : upper.includes('TIMES') || upper === 'F4' || upper.includes('SERIF')
        ? 'Georgia, "Times New Roman", serif'
        : '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif';
  return `${italic}${bold}${Math.max(1, size)}px ${family}`;
}

const rgbCss = (r: number, g: number, b: number): string =>
  `rgb(${Math.round(Math.max(0, Math.min(1, r)) * 255)}, ${Math.round(Math.max(0, Math.min(1, g)) * 255)}, ${Math.round(Math.max(0, Math.min(1, b)) * 255)})`;

const numAt = (args: readonly Token[], index: number, fallback = 0): number => {
  const t = args[index];
  return t?.kind === 'num' ? t.value : fallback;
};

/**
 * Renders a PDF page's native content stream onto a 2D canvas and returns extracted text spans
 * in unrotated page-point coordinates (top-left origin) for search and highlighting.
 */
export function renderPdfPageContent(
  ctx: CanvasRenderingContext2D | null,
  page: PdfPageModel,
  scale = 1,
): readonly PdfTextSpan[] {
  const tokens = tokenizePdfStream(page.stream);
  const spans: PdfTextSpan[] = [];
  const stateStack: GState[] = [];
  let gs: GState = { ...DEFAULT_STATE };
  let tx = 0;
  let ty = 0;
  let lineX = 0;
  let lineY = 0;
  let hasPath = false;
  let currentX = 0;
  let currentY = 0;

  if (ctx) {
    const dim = effectivePageSize(page);
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, dim.width * scale, dim.height * scale);
    ctx.scale(scale, scale);
    if (page.rotation === 90) {
      ctx.translate(page.height, 0);
      ctx.rotate(Math.PI / 2);
    } else if (page.rotation === 180) {
      ctx.translate(page.width, page.height);
      ctx.rotate(Math.PI);
    } else if (page.rotation === 270) {
      ctx.translate(0, page.width);
      ctx.rotate(-Math.PI / 2);
    }
    // Transform from PDF bottom-left Y-up to Canvas top-left Y-down.
    ctx.translate(0, page.height);
    ctx.scale(1, -1);
    ctx.fillStyle = gs.fill;
    ctx.strokeStyle = gs.stroke;
    ctx.lineWidth = gs.lineWidth;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
  }

  const drawTextRun = (text: string): void => {
    if (!text) return;
    const size = Math.max(4, gs.fontSize);
    let width = text.length * size * 0.54;
    if (ctx) {
      ctx.save();
      ctx.globalAlpha = gs.fillAlpha;
      ctx.fillStyle = gs.fill;
      ctx.font = cssFont(gs.fontName, size);
      // Unflip Y locally so glyphs render upright
      ctx.translate(tx, ty);
      ctx.scale(1, -1);
      ctx.fillText(text, 0, 0);
      const measured = ctx.measureText(text).width;
      if (Number.isFinite(measured) && measured > 0) width = measured;
      ctx.restore();
    }
    spans.push({
      text,
      x: tx,
      y: page.height - ty - size * 0.85,
      width,
      height: size * 1.15,
      fontSize: size,
    });
    tx += width;
  };

  let args: Token[] = [];
  for (const token of tokens) {
    if (token.kind !== 'op') {
      args.push(token);
      continue;
    }
    const op = token.value;
    switch (op) {
      case 'q':
        stateStack.push({ ...gs });
        ctx?.save();
        break;
      case 'Q':
        gs = stateStack.pop() ?? { ...DEFAULT_STATE };
        ctx?.restore();
        break;
      case 'cm':
        ctx?.transform(
          numAt(args, 0, 1),
          numAt(args, 1, 0),
          numAt(args, 2, 0),
          numAt(args, 3, 1),
          numAt(args, 4, 0),
          numAt(args, 5, 0),
        );
        break;
      case 'w':
        gs = { ...gs, lineWidth: Math.max(0.25, numAt(args, 0, 1)) };
        if (ctx) ctx.lineWidth = gs.lineWidth;
        break;
      case 'J':
        if (ctx) {
          const cap = numAt(args, 0, 0);
          ctx.lineCap = cap === 1 ? 'round' : cap === 2 ? 'square' : 'butt';
        }
        break;
      case 'j':
        if (ctx) {
          const join = numAt(args, 0, 0);
          ctx.lineJoin = join === 1 ? 'round' : join === 2 ? 'bevel' : 'miter';
        }
        break;
      case 'd':
        if (ctx && args[0]?.kind === 'arr') {
          ctx.setLineDash(
            args[0].value
              .filter((t): t is Extract<Token, { kind: 'num' }> => t.kind === 'num')
              .map((t) => t.value),
          );
        }
        break;
      case 'gs':
        if (args[0]?.kind === 'name') {
          const alphaMatch = /^GS(\d+)$/i.exec(args[0].value);
          if (alphaMatch) {
            const alpha = Math.max(0.05, Math.min(1, Number(alphaMatch[1]) / 100));
            gs = { ...gs, fillAlpha: alpha, strokeAlpha: alpha };
          }
        }
        break;
      case 'rg':
      case 'sc':
      case 'scn':
        if (args.length >= 3) {
          gs = { ...gs, fill: rgbCss(numAt(args, 0), numAt(args, 1), numAt(args, 2)) };
          if (ctx) ctx.fillStyle = gs.fill;
        }
        break;
      case 'RG':
      case 'SC':
      case 'SCN':
        if (args.length >= 3) {
          gs = { ...gs, stroke: rgbCss(numAt(args, 0), numAt(args, 1), numAt(args, 2)) };
          if (ctx) ctx.strokeStyle = gs.stroke;
        }
        break;
      case 'g': {
        const v = numAt(args, 0);
        gs = { ...gs, fill: rgbCss(v, v, v) };
        if (ctx) ctx.fillStyle = gs.fill;
        break;
      }
      case 'G': {
        const v = numAt(args, 0);
        gs = { ...gs, stroke: rgbCss(v, v, v) };
        if (ctx) ctx.strokeStyle = gs.stroke;
        break;
      }
      case 'k':
      case 'K': {
        const c = numAt(args, 0);
        const m = numAt(args, 1);
        const y = numAt(args, 2);
        const k = numAt(args, 3);
        const col = rgbCss((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));
        gs = op === 'k' ? { ...gs, fill: col } : { ...gs, stroke: col };
        if (ctx) {
          if (op === 'k') ctx.fillStyle = col;
          else ctx.strokeStyle = col;
        }
        break;
      }
      case 'm':
        if (!hasPath) {
          ctx?.beginPath();
          hasPath = true;
        }
        currentX = numAt(args, 0);
        currentY = numAt(args, 1);
        ctx?.moveTo(currentX, currentY);
        break;
      case 'l':
        currentX = numAt(args, 0);
        currentY = numAt(args, 1);
        ctx?.lineTo(currentX, currentY);
        break;
      case 'c':
        currentX = numAt(args, 4);
        currentY = numAt(args, 5);
        ctx?.bezierCurveTo(
          numAt(args, 0),
          numAt(args, 1),
          numAt(args, 2),
          numAt(args, 3),
          currentX,
          currentY,
        );
        break;
      case 'v':
        ctx?.bezierCurveTo(
          currentX,
          currentY,
          numAt(args, 0),
          numAt(args, 1),
          numAt(args, 2),
          numAt(args, 3),
        );
        currentX = numAt(args, 2);
        currentY = numAt(args, 3);
        break;
      case 'y':
        currentX = numAt(args, 2);
        currentY = numAt(args, 3);
        ctx?.bezierCurveTo(numAt(args, 0), numAt(args, 1), currentX, currentY, currentX, currentY);
        break;
      case 're':
        if (!hasPath) {
          ctx?.beginPath();
          hasPath = true;
        }
        ctx?.rect(numAt(args, 0), numAt(args, 1), numAt(args, 2), numAt(args, 3));
        break;
      case 'h':
        ctx?.closePath();
        break;
      case 'S':
      case 's':
        if (op === 's') ctx?.closePath();
        if (ctx) {
          ctx.save();
          ctx.globalAlpha = gs.strokeAlpha;
          ctx.strokeStyle = gs.stroke;
          ctx.stroke();
          ctx.restore();
        }
        hasPath = false;
        break;
      case 'f':
      case 'F':
      case 'f*':
        if (ctx) {
          ctx.save();
          ctx.globalAlpha = gs.fillAlpha;
          ctx.fillStyle = gs.fill;
          ctx.fill(op === 'f*' ? 'evenodd' : 'nonzero');
          ctx.restore();
        }
        hasPath = false;
        break;
      case 'B':
      case 'B*':
      case 'b':
      case 'b*':
        if (op === 'b' || op === 'b*') ctx?.closePath();
        if (ctx) {
          ctx.save();
          ctx.globalAlpha = gs.fillAlpha;
          ctx.fillStyle = gs.fill;
          ctx.fill(op.endsWith('*') ? 'evenodd' : 'nonzero');
          ctx.globalAlpha = gs.strokeAlpha;
          ctx.strokeStyle = gs.stroke;
          ctx.stroke();
          ctx.restore();
        }
        hasPath = false;
        break;
      case 'n':
        hasPath = false;
        break;
      case 'W':
      case 'W*':
        ctx?.clip(op === 'W*' ? 'evenodd' : 'nonzero');
        break;
      case 'BT':
        tx = 0;
        ty = 0;
        lineX = 0;
        lineY = 0;
        break;
      case 'Tf':
        if (args[0]?.kind === 'name') {
          gs = { ...gs, fontName: args[0].value, fontSize: Math.abs(numAt(args, 1, 12)) };
        }
        break;
      case 'TL':
        gs = { ...gs, leading: numAt(args, 0, gs.fontSize * 1.2) };
        break;
      case 'Td':
      case 'TD':
        lineX += numAt(args, 0);
        lineY += numAt(args, 1);
        tx = lineX;
        ty = lineY;
        if (op === 'TD') gs = { ...gs, leading: -numAt(args, 1) };
        break;
      case 'Tm':
        lineX = numAt(args, 4);
        lineY = numAt(args, 5);
        tx = lineX;
        ty = lineY;
        break;
      case 'T*':
        lineY -= gs.leading;
        tx = lineX;
        ty = lineY;
        break;
      case 'Tj':
        if (args[0]?.kind === 'str') drawTextRun(args[0].value);
        break;
      case "'":
        lineY -= gs.leading;
        tx = lineX;
        ty = lineY;
        if (args[0]?.kind === 'str') drawTextRun(args[0].value);
        break;
      case 'TJ':
        if (args[0]?.kind === 'arr') {
          let joined = '';
          for (const item of args[0].value) {
            if (item.kind === 'str') joined += item.value;
            else if (item.kind === 'num' && item.value < -180) joined += ' ';
          }
          drawTextRun(joined);
        }
        break;
      default:
        break;
    }
    args = [];
  }

  ctx?.restore();
  return spans;
}

/** Extracts text spans from a PDF page without requiring a canvas context (for search/tests). */
export function extractPdfPageText(page: PdfPageModel): readonly PdfTextSpan[] {
  return renderPdfPageContent(null, page, 1);
}
