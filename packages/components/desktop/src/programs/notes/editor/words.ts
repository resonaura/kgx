/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Marks, Run } from '../text/types.js';

/** Letters of one look inside a word. */
export interface Piece {
  readonly text: string;
  readonly marks: Marks;
}

/** What a line never breaks: a word with the spaces after it. */
export interface Word {
  readonly from: number;
  readonly to: number;
  readonly pieces: readonly Piece[];
}

/**
 * Scripts without spaces break between any two letters, and so does a word too long for a line,
 * such as an address.
 */
const WORD =
  /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]\s*|[^\s\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]{1,16}\s*|\s+/gu;

export function wordsOf(runs: readonly Run[]): readonly Word[] {
  const text = runs.map((run) => run.text).join('');
  const words: Word[] = [];
  let run = 0;
  let runStart = 0;
  for (const found of text.matchAll(WORD)) {
    const from = found.index;
    const to = from + found[0].length;
    const pieces: Piece[] = [];
    let at = from;
    while (at < to) {
      const current = runs[run];
      if (!current) break;
      const end = Math.min(to, runStart + current.text.length);
      if (end > at) pieces.push({ text: text.slice(at, end), marks: current.marks });
      at = Math.max(at, end);
      if (at < to || end === runStart + current.text.length) {
        runStart += current.text.length;
        run += 1;
      }
    }
    words.push({ from, to, pieces });
  }
  return words;
}

/** The first letters of a word. */
export function headOf(pieces: readonly Piece[], count: number): readonly Piece[] {
  let left = count;
  return pieces.flatMap((piece): Piece[] => {
    const text = piece.text.slice(0, Math.max(0, left));
    left -= piece.text.length;
    return text === '' ? [] : [{ ...piece, text }];
  });
}

export const middleOf = (pieces: readonly Piece[], from: number, to: number): readonly Piece[] => {
  let left = from;
  return headOf(pieces, to).flatMap((piece): Piece[] => {
    const text = piece.text.slice(Math.max(0, left));
    left -= piece.text.length;
    return text === '' ? [] : [{ ...piece, text }];
  });
};
