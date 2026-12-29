/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { calloutPoints, fontOf, type TextFace, lineOnWords } from '../markup/shapes.js';
import { pdfString, winAnsi } from './text.js';
import {
  effectivePageSize,
  type MarkupFont,
  type MarkupItem,
  type MarkupPoint,
  type PdfPageModel,
} from './types.js';

/** A line of text as a picture: its letters are not in the fonts that every reader has. */
export interface PdfInk {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly color: readonly [number, number, number];
  /** How much ink there is at each point, a byte for one. */
  readonly alpha: Uint8Array;
}

/** The length of a number in a file: two places are finer than any printer. */
export const f = (n: number): string => (Number.isFinite(n) ? String(Number(n.toFixed(2))) : '0');

const INK_DENSITY = 4;

/** Names of the writer for the fonts every reader has: plain, bold, italic, both. */
const FACES: Readonly<Record<MarkupFont, readonly [string, string, string, string]>> = {
  sans: ['YVF1', 'YVF2', 'YVF5', 'YVF6'],
  serif: ['YVF4', 'YVF10', 'YVF11', 'YVF12'],
  mono: ['YVF3', 'YVF7', 'YVF8', 'YVF9'],
};
const PLAIN: TextFace = { bold: false };

const faceOf = ({ font, bold, italic }: TextFace): string =>
  FACES[font ?? 'sans'][(bold === false ? 0 : 1) + (italic ? 2 : 0)] ?? 'YVF1';

/** How wide a line is: only lines that are not at the left need to know. */
export function widthOf(line: string, size: number, face: TextFace): number {
  const pen =
    typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!pen) return line.length * size * (face.font === 'mono' ? 0.6 : 0.5);
  pen.font = fontOf(face, size);
  return pen.measureText(line).width;
}

function inkOf(
  text: string,
  size: number,
  color: string,
  face: TextFace,
  name: string,
): PdfInk | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  const font = fontOf(face, size * INK_DENSITY);
  context.font = font;
  canvas.width = Math.max(1, Math.ceil(context.measureText(text).width) + 2 * INK_DENSITY);
  canvas.height = Math.ceil(size * 1.4 * INK_DENSITY);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) return null;
  pen.font = font;
  pen.fillStyle = '#000000';
  pen.fillText(text, 0, size * INK_DENSITY);
  const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
  const alpha = new Uint8Array(canvas.width * canvas.height);
  for (let at = 0; at < alpha.length; at += 1) alpha[at] = data[at * 4 + 3] ?? 0;
  return { name, width: canvas.width, height: canvas.height, color: parseHexColor(color), alpha };
}

export function writeLine(
  line: string,
  x: number,
  y: number,
  size: number,
  color: string,
  face: TextFace,
  inks: PdfInk[],
): readonly string[] {
  const plain = winAnsi(line);
  const ink = plain === null ? inkOf(line, size, color, face, `YVI${inks.length}`) : null;
  if (ink) {
    inks.push(ink);
    const width = ink.width / INK_DENSITY;
    const height = ink.height / INK_DENSITY;
    return [
      `q ${f(width)} 0 0 ${f(height)} ${f(x)} ${f(y - (height - size))} cm /${ink.name} Do Q`,
    ];
  }
  const text = plain ?? [...line].map((char) => winAnsi(char) ?? '?').join('');
  return [`BT /${faceOf(face)} ${f(size)} Tf ${f(x)} ${f(y)} Td ${pdfString(text)} Tj ET`];
}

function parseHexColor(color: string): readonly [number, number, number] {
  const hex = color.trim().replace(/^#/, '');
  if (hex.length === 3) {
    return [
      parseInt((hex[0] ?? '0') + (hex[0] ?? '0'), 16) / 255,
      parseInt((hex[1] ?? '0') + (hex[1] ?? '0'), 16) / 255,
      parseInt((hex[2] ?? '0') + (hex[2] ?? '0'), 16) / 255,
    ];
  }
  if (hex.length >= 6) {
    return [
      parseInt(hex.slice(0, 2), 16) / 255,
      parseInt(hex.slice(2, 4), 16) / 255,
      parseInt(hex.slice(4, 6), 16) / 255,
    ];
  }
  return [0.1, 0.1, 0.12];
}

/** The state in which a colour lets the letters under it through. */
export const MULTIPLY = 'YVM';

function gsNameFor(opacity: number): string {
  const step = Math.max(10, Math.min(100, Math.round(opacity * 10) * 10));
  return `/YVG${step}`;
}

/** The colour inside a shape. One that is only marked as filled has a tint of its line. */
function fillOf(item: { readonly fill?: string; readonly filled?: boolean }, alpha: number) {
  if (item.fill) {
    const [r, g, b] = parseHexColor(item.fill);
    return { before: `${f(r)} ${f(g)} ${f(b)} rg`, tint: false };
  }
  return item.filled ? { before: `${gsNameFor(alpha * 0.25)} gs`, tint: true } : null;
}

/** A closed outline, filled first when it has something inside, and then its line. */
function shapeOps(
  item: { readonly strokeWidth: number; readonly fill?: string; readonly filled?: boolean },
  path: string,
  alpha: number,
): readonly string[] {
  const width = `${f(item.strokeWidth)} w`;
  const inside = fillOf(item, alpha);
  if (!inside) return [width, path, 'S'];
  return inside.tint
    ? [width, 'q', inside.before, path, 'f', 'Q', path, 'S']
    : [width, inside.before, path, 'B'];
}

const outline = (points: readonly MarkupPoint[]): string =>
  `${points.map(({ x, y }, at) => `${f(x)} ${f(y)} ${at === 0 ? 'm' : 'l'}`).join(' ')} h`;

/** Converts normalized Viewer markup items into standards-compliant PDF drawing operators. */
function compileMarkup(
  markup: readonly MarkupItem[],
  pageW: number,
  pageH: number,
  inks: PdfInk[],
): string {
  const ops: string[] = [];
  const px = (nx: number): number => nx * pageW;
  const py = (ny: number): number => pageH - ny * pageH;

  for (const item of markup) {
    const [r, g, b] = parseHexColor(item.color);
    const alpha = Math.max(0.1, Math.min(1, item.opacity));
    ops.push('q');
    if (alpha < 0.98) ops.push(`${gsNameFor(alpha)} gs`);
    ops.push(`${f(r)} ${f(g)} ${f(b)} RG ${f(r)} ${f(g)} ${f(b)} rg`);
    ops.push('1 J 1 j');

    if (item.kind === 'mark') {
      if (item.style === 'highlight') ops.push(`/${MULTIPLY} gs`);
      for (const quad of item.quads) {
        if (item.style === 'highlight') {
          ops.push(`${outline(quad.map(({ x, y }) => ({ x: px(x), y: py(y) })))} f`);
          continue;
        }
        const { from, to, high } = lineOnWords(quad, item.style, pageW, pageH);
        ops.push(
          `${f(high)} w ${f(from.x)} ${f(pageH - from.y)} m ${f(to.x)} ${f(pageH - to.y)} l S`,
        );
      }
    } else if (item.kind === 'pen' || item.kind === 'highlighter') {
      if (item.points.length >= 2) {
        const width =
          item.kind === 'highlighter' ? Math.max(8, item.strokeWidth * 3) : item.strokeWidth;
        ops.push(`${f(width)} w`);
        const first = item.points[0]!;
        ops.push(`${f(px(first.x))} ${f(py(first.y))} m`);
        for (let i = 1; i < item.points.length; i += 1) {
          const pt = item.points[i]!;
          ops.push(`${f(px(pt.x))} ${f(py(pt.y))} l`);
        }
        ops.push('S');
      }
    } else if (item.kind === 'redact') {
      const rx = px(Math.min(item.x, item.x + item.width));
      const rw = Math.abs(item.width) * pageW;
      const rh = Math.abs(item.height) * pageH;
      const ry = pageH - Math.max(item.y, item.y + item.height) * pageH;
      ops.push(`0.05 0.05 0.06 rg ${f(rx)} ${f(ry)} ${f(rw)} ${f(rh)} re f`);
    } else if (item.kind === 'rect') {
      const rx = px(Math.min(item.x, item.x + item.width));
      const rw = Math.abs(item.width) * pageW;
      const rh = Math.abs(item.height) * pageH;
      const ry = pageH - Math.max(item.y, item.y + item.height) * pageH;
      ops.push(...shapeOps(item, `${f(rx)} ${f(ry)} ${f(rw)} ${f(rh)} re`, alpha));
    } else if (item.kind === 'callout') {
      const corners = calloutPoints(item).map(({ x, y }) => ({ x: px(x), y: py(y) }));
      ops.push(...shapeOps(item, outline(corners), alpha));
    } else if (item.kind === 'ellipse') {
      const cx = px(item.x + item.width / 2);
      const cy = py(item.y + item.height / 2);
      const rx = (Math.abs(item.width) * pageW) / 2;
      const ry = (Math.abs(item.height) * pageH) / 2;
      const k = 0.5522847498;
      const ring = [
        `${f(cx + rx)} ${f(cy)} m`,
        `${f(cx + rx)} ${f(cy + ry * k)} ${f(cx + rx * k)} ${f(cy + ry)} ${f(cx)} ${f(cy + ry)} c`,
        `${f(cx - rx * k)} ${f(cy + ry)} ${f(cx - rx)} ${f(cy + ry * k)} ${f(cx - rx)} ${f(cy)} c`,
        `${f(cx - rx)} ${f(cy - ry * k)} ${f(cx - rx * k)} ${f(cy - ry)} ${f(cx)} ${f(cy - ry)} c`,
        `${f(cx + rx * k)} ${f(cy - ry)} ${f(cx + rx)} ${f(cy - ry * k)} ${f(cx + rx)} ${f(cy)} c`,
        'h',
      ].join(' ');
      ops.push(...shapeOps(item, ring, alpha));
    } else if (item.kind === 'line' || item.kind === 'arrow') {
      const x1 = px(item.x1);
      const y1 = py(item.y1);
      const x2 = px(item.x2);
      const y2 = py(item.y2);
      ops.push(`${f(item.strokeWidth)} w ${f(x1)} ${f(y1)} m ${f(x2)} ${f(y2)} l S`);
      if (item.kind === 'arrow') {
        const angle = Math.atan2(y2 - y1, x2 - x1);
        const head = Math.max(10, item.strokeWidth * 4);
        const a1 = angle + Math.PI * 0.82;
        const a2 = angle - Math.PI * 0.82;
        ops.push(
          `${f(x2)} ${f(y2)} m ${f(x2 + Math.cos(a1) * head)} ${f(y2 + Math.sin(a1) * head)} l ${f(x2 + Math.cos(a2) * head)} ${f(y2 + Math.sin(a2) * head)} l h f`,
        );
      }
    } else if (item.kind === 'text') {
      const tx = px(item.x);
      const ty = py(item.y);
      const size = Math.max(8, item.fontSize);
      const lines = item.text.split('\n');
      if (item.background) {
        const [br, bg, bb] = parseHexColor(item.background);
        const boxW = Math.max(...lines.map((l) => l.length), 4) * size * 0.58 + 12;
        const boxH = lines.length * size * 1.3 + 8;
        ops.push(
          `${f(br)} ${f(bg)} ${f(bb)} rg ${f(tx - 6)} ${f(ty - boxH + size + 2)} ${f(boxW)} ${f(boxH)} re f`,
        );
        ops.push(`${f(r)} ${f(g)} ${f(b)} rg`);
      }
      const part = item.align === 'center' ? 0.5 : item.align === 'right' ? 1 : 0;
      const widths = part ? lines.map((line) => widthOf(line, size, item)) : [];
      const widest = Math.max(0, ...widths);
      lines.forEach((line, row) => {
        const left = tx + (widest - (widths[row] ?? widest)) * part;
        ops.push(...writeLine(line, left, ty - row * size * 1.3, size, item.color, item, inks));
      });
    } else if (item.kind === 'note') {
      const nx = px(item.x);
      const ny = py(item.y);
      ops.push(
        `1 0.86 0.32 rg ${f(nx)} ${f(ny - 20)} 20 20 re f`,
        `0.65 0.48 0.06 RG 1 w ${f(nx)} ${f(ny - 20)} 20 20 re S`,
        '0.2 0.16 0.04 rg',
        ...writeLine(
          item.text.replace(/\s+/g, ' ').slice(0, 80),
          nx + 26,
          ny - 13,
          9,
          '#332a0a',
          PLAIN,
          inks,
        ),
      );
    } else if (item.kind === 'signature') {
      if (item.filled) {
        for (const stroke of item.strokes)
          ops.push(
            outline(
              stroke.map(({ x, y }) => ({
                x: px(item.x + x * item.width),
                y: py(item.y + y * item.height),
              })),
            ),
          );
        ops.push('f*');
      }
      ops.push(`${f(Math.max(1.5, item.strokeWidth))} w`);
      for (const stroke of item.filled ? [] : item.strokes) {
        if (stroke.length < 2) continue;
        const first = stroke[0]!;
        ops.push(
          `${f(px(item.x + first.x * item.width))} ${f(py(item.y + first.y * item.height))} m`,
        );
        for (let i = 1; i < stroke.length; i += 1) {
          const pt = stroke[i]!;
          ops.push(`${f(px(item.x + pt.x * item.width))} ${f(py(item.y + pt.y * item.height))} l`);
        }
        ops.push('S');
      }
    }
    ops.push('Q');
  }
  return ops.join('\n');
}

/** From the page as it is seen, turned and cut, to the space of its own content. */
function seenToPage(page: PdfPageModel): string {
  const { width, height, rotation } = page;
  const left = page.origin?.x ?? 0;
  const bottom = page.origin?.y ?? 0;
  if (rotation === 90) return `0 1 -1 0 ${f(left + width)} ${f(bottom)} cm`;
  if (rotation === 180) return `-1 0 0 -1 ${f(left + width)} ${f(bottom + height)} cm`;
  if (rotation === 270) return `0 -1 1 0 ${f(left)} ${f(bottom + height)} cm`;
  return `1 0 0 1 ${f(left)} ${f(bottom)} cm`;
}

/** What draws the markup of a page into the page, and the pictures it needs. */
export function bakeMarkup(page: PdfPageModel): {
  readonly content: string;
  readonly inks: readonly PdfInk[];
} {
  const inks: PdfInk[] = [];
  const seen = effectivePageSize(page);
  const drawn = compileMarkup(page.markup, seen.width, seen.height, inks);
  return { content: `q ${seenToPage(page)}\n${drawn}\nQ`, inks };
}
