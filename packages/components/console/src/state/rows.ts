/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isShape } from './shapes.js';
import type { IBufferCell, IBufferLine } from '@xterm/headless';

/** A number of the palette, a colour as `0xRRGGBB` below zero minus one, or the usual one. */
export type CellColor = number | null;
export const rgbColor = (rgb: number): CellColor => -1 - rgb;

/** Letters beside each other that look the same. */
export interface Run {
  readonly col: number;
  /** In cells. */
  readonly width: number;
  readonly text: string;
  readonly fg: CellColor;
  readonly bg: CellColor;
  readonly inverse: boolean;
  readonly bold: boolean;
  readonly dim: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly strike: boolean;
  readonly hidden: boolean;
}

export interface Row {
  readonly runs: readonly Run[];
  /** Two rows with the same key look the same. */
  readonly key: string;
}

const colorOf = (isDefault: boolean, isRgb: boolean, value: number): CellColor =>
  isDefault ? null : isRgb ? rgbColor(value) : value;

/** One line of the buffer in runs. `cell` is used again for each, so that none is made anew. */
export function rowOf(line: IBufferLine | undefined, cols: number, cell: IBufferCell): Row {
  const runs: Run[] = [];
  let key = '';
  let last: { run: Run; look: string; plain: boolean; text: string; width: number } | null = null;
  const end = (): void => {
    if (!last) return;
    const { run, look, text, width } = last;
    last = null;
    const seen = run.bg !== null || run.inverse || run.underline || run.strike;
    if (!seen && text.trim() === '') return;
    const kept = seen ? text : text.trimEnd();
    runs.push({ ...run, text: kept, width: width - (text.length - kept.length) });
    key += `${run.col}:${look}:${text}\n`;
  };
  for (let col = 0; line && col < cols; col += 1) {
    if (!line.getCell(col, cell)) break;
    const width = cell.getWidth();
    if (width === 0) continue;
    const text = cell.getChars() || ' ';
    const fg = colorOf(cell.isFgDefault(), cell.isFgRGB(), cell.getFgColor());
    const bg = colorOf(cell.isBgDefault(), cell.isBgRGB(), cell.getBgColor());
    const marks =
      (cell.isInverse() ? 1 : 0) |
      (cell.isBold() ? 2 : 0) |
      (cell.isDim() ? 4 : 0) |
      (cell.isItalic() ? 8 : 0) |
      (cell.isUnderline() ? 16 : 0) |
      (cell.isStrikethrough() ? 32 : 0) |
      (cell.isInvisible() ? 64 : 0);
    const look = `${fg},${bg},${marks}`;
    // Only these are surely as wide as a cell in every font; others are placed one by one.
    const plain = width === 1 && text.length === 1 && text >= ' ' && text <= '~';
    // The same line drawn on and on is one long line.
    const same = last !== null && isShape(text) && last.text[0] === text;
    if (last && last.look === look && ((plain && last.plain) || same)) {
      last.text += text;
      last.width += 1;
      continue;
    }
    end();
    last = {
      look,
      plain,
      text,
      width,
      run: {
        col,
        width,
        text,
        fg,
        bg,
        inverse: (marks & 1) > 0,
        bold: (marks & 2) > 0,
        dim: (marks & 4) > 0,
        italic: (marks & 8) > 0,
        underline: (marks & 16) > 0,
        strike: (marks & 32) > 0,
        hidden: (marks & 64) > 0,
      },
    };
  }
  end();
  return { runs, key };
}
