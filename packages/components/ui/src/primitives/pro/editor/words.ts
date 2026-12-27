/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DocMarks, DocRun } from './types.js';

export interface DocPiece {
  readonly text: string;
  readonly marks: DocMarks;
  readonly display?: string;
}

export interface DocWord {
  readonly from: number;
  readonly to: number;
  readonly pieces: readonly DocPiece[];
}

const CHUNK = 48;

const take = (pieces: readonly DocPiece[], from: number, to: number): readonly DocPiece[] => {
  const out: DocPiece[] = [];
  let at = 0;
  for (const piece of pieces) {
    const start = Math.max(0, from - at);
    const end = Math.min(piece.text.length, to - at);
    if (end > start) out.push({ ...piece, text: piece.text.slice(start, end) });
    at += piece.text.length;
  }
  return out;
};

export const docHeadOf = (pieces: readonly DocPiece[], to: number): readonly DocPiece[] =>
  take(pieces, 0, to);

export const docMiddleOf = (
  pieces: readonly DocPiece[],
  from: number,
  to: number,
): readonly DocPiece[] => take(pieces, from, to);

/** Breaks rich inline runs into wrappable word clusters preserving marks across boundaries. */
export function docWordsOfRuns(runs: readonly DocRun[]): readonly DocWord[] {
  const words: DocWord[] = [];
  let pieces: DocPiece[] = [];
  let from = 0;
  let at = 0;
  let length = 0;
  const finish = (): void => {
    if (pieces.length === 0) return;
    words.push({ from, to: at, pieces });
    pieces = [];
    from = at;
    length = 0;
  };
  for (const { text, marks } of runs) {
    for (const part of text.matchAll(/\S+|\s+/g)) {
      const token = part[0];
      const white = /^\s/.test(token);
      if (white && pieces.length === 0) {
        for (let i = 0; i < token.length; i += CHUNK) {
          const piece = token.slice(i, i + CHUNK);
          pieces.push({ text: piece, marks });
          at += piece.length;
          finish();
        }
        continue;
      }
      if (white) {
        pieces.push({ text: token, marks });
        at += token.length;
        finish();
        continue;
      }
      for (let i = 0; i < token.length; i += CHUNK) {
        const piece = token.slice(i, i + CHUNK);
        if (length + piece.length > CHUNK && length > 0) finish();
        pieces.push({ text: piece, marks });
        at += piece.length;
        length += piece.length;
        if (length >= CHUNK) finish();
      }
    }
  }
  finish();
  return words;
}
