/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fontOf, type TextFace } from '../../viewer/markup/shapes.js';
import { winAnsi } from '../../viewer/pdf/text.js';

/** How wide the letters of Helvetica are, which every reader and printer has, in thousandths. */
const PLAIN =
  '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'
    .split(' ')
    .map(Number);
const BOLD =
  '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'
    .split(' ')
    .map(Number);
/** Signs that are no letter with a mark: plain and bold. */
const SIGNS: Readonly<Record<string, readonly [number, number]>> = {
  '‘': [222, 278],
  '’': [222, 278],
  '‚': [222, 278],
  '“': [333, 500],
  '”': [333, 500],
  '„': [333, 500],
  '•': [350, 350],
  '–': [556, 556],
  '—': [1000, 1000],
  '…': [1000, 1000],
  '™': [1000, 1000],
  '«': [556, 556],
  '»': [556, 556],
  '‹': [333, 333],
  '›': [333, 333],
  ß: [611, 611],
  Æ: [1000, 1000],
  æ: [889, 889],
  Œ: [1000, 1000],
  œ: [944, 944],
  Ø: [778, 778],
  ø: [611, 611],
  '©': [737, 737],
  '®': [737, 737],
  '°': [400, 400],
  '·': [278, 278],
  '\u00a0': [278, 278],
  '×': [584, 584],
  '÷': [584, 584],
  '±': [584, 584],
  '¡': [333, 333],
  '¿': [611, 611],
};
const MONO = 0.6;

function plainWidth(text: string, bold: boolean): number {
  const table = bold ? BOLD : PLAIN;
  let sum = 0;
  for (const char of text) {
    const sign = SIGNS[char];
    const base = char.normalize('NFD').charCodeAt(0);
    sum += sign ? sign[bold ? 1 : 0] : (table[base - 32] ?? 556);
  }
  return sum / 1000;
}

let pen: CanvasRenderingContext2D | null | undefined;
const penOf = (): CanvasRenderingContext2D | null =>
  (pen ??=
    typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d'));

/** True where the letters are among those that every printer has. */
export const isPlain = (text: string): boolean => winAnsi(text) !== null;

/** How wide a piece of a line is on paper. Letters that are drawn are as wide as the host draws. */
export function widthOn(text: string, size: number, face: TextFace): number {
  if (isPlain(text))
    return (
      size * (face.font === 'mono' ? text.length * MONO : plainWidth(text, face.bold ?? false))
    );
  const context = penOf();
  if (!context) return text.length * size * 0.56;
  context.font = fontOf(face, 100);
  return (context.measureText(text).width / 100) * size;
}

export interface DrawnLetters {
  readonly width: number;
  readonly height: number;
  /** Four bytes for a pixel. */
  readonly pixels: Uint8Array;
}
/** Dots of a letter for each point: enough for a printer with 300 of them on an inch. */
export const DOTS = 4.2;
/** The part of the height of a line that is above its foot, and all of it. */
export const RISE = 1.05;
export const TALL = 1.4;

/** Letters and pictures of letters that no printer has, as they look. */
export function drawLetters(
  text: string,
  size: number,
  face: TextFace,
  color: string,
): DrawnLetters | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(widthOn(text, size, face) * DOTS) + 2);
  canvas.height = Math.max(1, Math.ceil(size * TALL * DOTS));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.font = fontOf(face, size * DOTS);
  context.fillStyle = color;
  context.fillText(text, 0, size * RISE * DOTS);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return {
    width: canvas.width,
    height: canvas.height,
    pixels: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
  };
}
