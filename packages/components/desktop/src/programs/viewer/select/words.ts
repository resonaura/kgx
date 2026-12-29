/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { turned } from '../markup/map.js';
import type { MarkupPoint, PdfPageModel, PdfTextSpan, Quad } from '../pdf/types.js';

/** A place between two letters of a page. */
export interface WordPlace {
  readonly span: number;
  readonly char: number;
}

/** A part of the text of a page. */
export interface WordRange {
  readonly from: WordPlace;
  readonly to: WordPlace;
}

type Turn = Pick<PdfPageModel, 'width' | 'height' | 'rotation'>;

/** From the page as it is seen, 0..1, to points of the page as it lies in the file. */
export function toPaper(page: Turn, seen: MarkupPoint): MarkupPoint {
  let at = seen;
  for (let left = page.rotation; left > 0; left -= 90) at = turned(-90)(at);
  return { x: at.x * page.width, y: at.y * page.height };
}

export function toSeen(page: Turn, { x, y }: MarkupPoint): MarkupPoint {
  let at: MarkupPoint = { x: x / page.width, y: y / page.height };
  for (let left = page.rotation; left > 0; left -= 90) at = turned(90)(at);
  return at;
}

let pen: CanvasRenderingContext2D | null | undefined;

/** Which part of a line stands before a letter. A line has no widths of its letters, so they are guessed. */
function partBefore(text: string, char: number): number {
  if (char <= 0) return 0;
  if (char >= text.length) return 1;
  if (pen === undefined) {
    pen =
      typeof document === 'undefined'
        ? null
        : (document.createElement('canvas').getContext('2d') ?? null);
    if (pen) pen.font = '100px sans-serif';
  }
  const whole = pen?.measureText(text).width ?? 0;
  return pen && whole > 0 ? pen.measureText(text.slice(0, char)).width / whole : char / text.length;
}

/** The part of a line between two of its letters. */
export function cutSpan(span: PdfTextSpan, from: number, to: number): PdfTextSpan {
  const [a, b] = [partBefore(span.text, from), partBefore(span.text, to)];
  return {
    ...span,
    text: span.text.slice(from, to),
    x: span.x + a * span.width,
    width: (b - a) * span.width,
  };
}

function charAt({ text, x, width }: PdfTextSpan, at: number): number {
  const part = (at - x) / Math.max(1e-6, width);
  if (part <= 0) return 0;
  if (part >= 1) return text.length;
  let [low, high] = [0, text.length];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (partBefore(text, middle) <= part) low = middle;
    else high = middle;
  }
  return part - partBefore(text, low) > partBefore(text, high) - part ? high : low;
}

/** The letters nearest to a place, and how far from it they are in points. */
export function placeAt(
  spans: readonly PdfTextSpan[],
  { x, y }: MarkupPoint,
): { readonly place: WordPlace; readonly away: number } | null {
  let [found, least, away] = [0, Infinity, 0];
  spans.forEach((one, at) => {
    const aside = Math.max(0, one.x - x, x - one.x - one.width);
    const over = Math.max(0, one.y - y, y - one.y - one.height);
    // A pull below a line means the lines, and not the letters that happen to be nearer.
    const cost = over * 4 + aside;
    if (cost < least) [found, least, away] = [at, cost, Math.hypot(aside, over)];
  });
  const span = spans[found];
  return span ? { place: { span: found, char: charAt(span, x) }, away } : null;
}

const before = (a: WordPlace, b: WordPlace): boolean =>
  a.span < b.span || (a.span === b.span && a.char <= b.char);

export const rangeOf = (a: WordPlace, b: WordPlace): WordRange =>
  before(a, b) ? { from: a, to: b } : { from: b, to: a };

export const isEmpty = ({ from, to }: WordRange): boolean =>
  from.span === to.span && from.char === to.char;

const LETTER = /[\p{L}\p{N}\p{M}_'’-]/u;

/** The word around a place, or the sign that stands there. */
export function wordAt(spans: readonly PdfTextSpan[], { span, char }: WordPlace): WordRange {
  const text = spans[span]?.text ?? '';
  const inside = Math.min(char, Math.max(0, text.length - 1));
  let [from, to] = [inside, Math.min(text.length, inside + 1)];
  if (LETTER.test(text[inside] ?? '')) {
    while (from > 0 && LETTER.test(text[from - 1] ?? '')) from -= 1;
    while (to < text.length && LETTER.test(text[to] ?? '')) to += 1;
  }
  return { from: { span, char: from }, to: { span, char: to } };
}

const sameLine = (a: PdfTextSpan, b: PdfTextSpan): boolean =>
  Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < Math.min(a.height, b.height) / 2;

/** All of the line that a place is on. */
export function lineAt(spans: readonly PdfTextSpan[], { span }: WordPlace): WordRange {
  const here = spans[span];
  let [from, to] = [span, span];
  if (here) {
    while (spans[from - 1] && sameLine(spans[from - 1] ?? here, here)) from -= 1;
    while (spans[to + 1] && sameLine(spans[to + 1] ?? here, here)) to += 1;
  }
  return { from: { span: from, char: 0 }, to: { span: to, char: spans[to]?.text.length ?? 0 } };
}

export const allOf = (spans: readonly PdfTextSpan[]): WordRange => ({
  from: { span: 0, char: 0 },
  to: { span: Math.max(0, spans.length - 1), char: spans.at(-1)?.text.length ?? 0 },
});

/** The pieces of lines that a range covers. */
export function piecesOf(
  spans: readonly PdfTextSpan[],
  { from, to }: WordRange,
): readonly PdfTextSpan[] {
  return spans.slice(from.span, to.span + 1).flatMap((span, at) => {
    const start = at === 0 ? from.char : 0;
    const end = from.span + at === to.span ? to.char : span.text.length;
    return end > start ? [cutSpan(span, start, end)] : [];
  });
}

/** The words of a range as they are read: with their lines, and with spaces where there were gaps. */
export function sayRange(spans: readonly PdfTextSpan[], range: WordRange): string {
  let out = '';
  let last: PdfTextSpan | null = null;
  for (const piece of piecesOf(spans, range)) {
    if (last && !sameLine(last, piece)) out += '\n';
    else if (
      last &&
      piece.x - last.x - last.width > piece.fontSize * 0.15 &&
      !/\s$/.test(out) &&
      !/^\s/.test(piece.text)
    )
      out += ' ';
    out += piece.text;
    last = piece;
  }
  return out;
}

/** The corners of what a range covers on the page as it is seen. Neighbours on a line are one. */
export function quadsOf(
  page: Turn,
  spans: readonly PdfTextSpan[],
  range: WordRange,
): readonly Quad[] {
  const boxes: PdfTextSpan[] = [];
  for (const piece of piecesOf(spans, range)) {
    const last = boxes.at(-1);
    if (last && sameLine(last, piece) && piece.x >= last.x && piece.x - last.x - last.width < 12) {
      const [top, low] = [
        Math.min(last.y, piece.y),
        Math.max(last.y + last.height, piece.y + piece.height),
      ];
      boxes[boxes.length - 1] = {
        ...last,
        y: top,
        height: low - top,
        width: Math.max(last.width, piece.x + piece.width - last.x),
      };
    } else boxes.push(piece);
  }
  return boxes.map(({ x, y, width, height }): Quad => [
    toSeen(page, { x, y }),
    toSeen(page, { x: x + width, y }),
    toSeen(page, { x: x + width, y: y + height }),
    toSeen(page, { x, y: y + height }),
  ]);
}
