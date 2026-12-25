/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SyntaxToken, SyntaxTokenRole } from '@kgx/ui';
import { leadingWhitespace } from '../model/indent.js';
import type { Marks, Run } from '../model/types.js';

/** Styled slice of characters inside a word. `display` overrides visual rendering (e.g. tabs/invisibles). */
export interface Piece {
  readonly text: string;
  readonly display?: string;
  readonly marks: Marks;
  readonly syntax?: SyntaxTokenRole;
  readonly invisible?: boolean;
}

/** An atomic non-breaking word slice with exact document-line character offsets `[from, to)`. */
export interface Word {
  readonly from: number;
  readonly to: number;
  readonly pieces: readonly Piece[];
}

const WORD_RE =
  /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]\s*|[^\s\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]{1,18}\s*|\s+/gu;

/** Splits rich-text runs into wrappable words while keeping exact character offsets. */
export function wordsOfRuns(runs: readonly Run[]): readonly Word[] {
  const text = runs.map((run) => run.text).join('');
  const words: Word[] = [];
  let run = 0;
  let runStart = 0;
  for (const found of text.matchAll(WORD_RE)) {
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

export interface CodeLineSplit {
  /** Leading indentation word placed in a non-wrapping left column for hanging-indent soft wrap. */
  readonly indentWord: Word | null;
  /** Remaining syntax-highlighted words that wrap neatly aligned to the right of `indentWord`. */
  readonly contentWords: readonly Word[];
  /** Number of visual indent stops (for drawing subtle indent guide lines). */
  readonly indentGuides: number;
}

/** Expands tabs & optional invisible glyphs into pieces while keeping 1:1 `text.length` offsets. */
function makeWhitespacePieces(
  raw: string,
  tabWidth: number,
  showInvisibles: boolean,
  startCol: number,
): { readonly pieces: readonly Piece[]; readonly endCol: number } {
  const pieces: Piece[] = [];
  let col = startCol;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (ch === '\t') {
      const span = tabWidth - (col % tabWidth);
      const display = showInvisibles ? `→${' '.repeat(Math.max(0, span - 1))}` : ' '.repeat(span);
      pieces.push({ text: '\t', display, marks: {}, invisible: showInvisibles });
      col += span;
    } else if (ch === ' ') {
      pieces.push({
        text: ' ',
        ...(showInvisibles ? { display: '·', invisible: true } : {}),
        marks: {},
      });
      col += 1;
    } else {
      pieces.push({ text: ch, marks: {} });
      col += 1;
    }
  }
  // Merge consecutive identical-kind spaces for lighter DOM/engine nodes
  const merged: Piece[] = [];
  for (const p of pieces) {
    const prev = merged.at(-1);
    if (
      prev &&
      prev.text !== '\t' &&
      p.text !== '\t' &&
      prev.invisible === p.invisible &&
      prev.syntax === p.syntax
    ) {
      merged[merged.length - 1] = {
        ...prev,
        text: prev.text + p.text,
        ...(prev.display !== undefined || p.display !== undefined
          ? { display: (prev.display ?? prev.text) + (p.display ?? p.text) }
          : {}),
      };
    } else {
      merged.push(p);
    }
  }
  return { pieces: merged, endCol: col };
}

/**
 * Splits a syntax-highlighted code line into an optional hanging-indent prefix word and
 * wrappable content words. Keeps exact 1:1 character offsets even when tabs or invisibles exist.
 */
export function splitCodeLine(
  rawLine: string,
  tokens: readonly SyntaxToken[],
  tabWidth: number,
  showInvisibles: boolean,
  hangingIndent: boolean,
): CodeLineSplit {
  if (rawLine === '') {
    return { indentWord: null, contentWords: [], indentGuides: 0 };
  }

  // Build per-character syntax role lookup from the highlight tokens
  const roles: SyntaxTokenRole[] = [];
  for (const tok of tokens) {
    for (let i = 0; i < tok.text.length && roles.length < rawLine.length; i += 1) {
      roles.push(tok.role);
    }
  }
  while (roles.length < rawLine.length) roles.push('plain');

  const lead = leadingWhitespace(rawLine);
  const leadPieces = makeWhitespacePieces(lead, tabWidth, showInvisibles, 0);
  const indentCols = leadPieces.endCol;
  const indentGuides = Math.floor(indentCols / Math.max(1, tabWidth));

  // Only split into a hanging-indent column when line actually has both indent and content,
  // and indent isn't excessively wide (> 36 cols) so narrow viewports keep writing space.
  const useHanging =
    hangingIndent && lead.length > 0 && lead.length < rawLine.length && indentCols <= 36;

  const indentWord: Word | null = useHanging
    ? { from: 0, to: lead.length, pieces: leadPieces.pieces }
    : null;

  const startOffset = useHanging ? lead.length : 0;
  const body = rawLine.slice(startOffset);
  const contentWords: Word[] = [];

  // If not using hanging indent, emit leading whitespace as word 0 inside contentWords
  let col = useHanging ? indentCols : 0;
  let bodyStart = 0;
  if (!useHanging && lead.length > 0) {
    contentWords.push({ from: 0, to: lead.length, pieces: leadPieces.pieces });
    col = indentCols;
    bodyStart = lead.length;
  }

  const rest = body.slice(bodyStart);
  const baseOffset = startOffset + bodyStart;

  for (const found of rest.matchAll(WORD_RE)) {
    const from = baseOffset + found.index;
    const to = from + found[0].length;
    const pieces: Piece[] = [];

    let i = from;
    while (i < to) {
      const ch = rawLine[i]!;
      if (ch === '\t' || (showInvisibles && ch === ' ')) {
        const ws = makeWhitespacePieces(ch, tabWidth, showInvisibles, col);
        pieces.push(...ws.pieces);
        col = ws.endCol;
        i += 1;
        continue;
      }
      const role = roles[i] ?? 'plain';
      let j = i + 1;
      while (j < to) {
        const nextCh = rawLine[j]!;
        if (nextCh === '\t' || (showInvisibles && nextCh === ' ')) break;
        if ((roles[j] ?? 'plain') !== role) break;
        j += 1;
      }
      const slice = rawLine.slice(i, j);
      pieces.push({ text: slice, marks: {}, syntax: role });
      col += slice.length;
      i = j;
    }
    contentWords.push({ from, to, pieces });
  }

  return { indentWord, contentWords, indentGuides };
}

/** Slices the first `count` raw characters of a piece array, preserving visual `display` text. */
export function headOf(pieces: readonly Piece[], count: number): readonly Piece[] {
  let left = count;
  return pieces.flatMap((piece): Piece[] => {
    if (left <= 0) return [];
    const len = piece.text.length;
    if (left >= len) {
      left -= len;
      return [piece];
    }
    const text = piece.text.slice(0, left);
    const display =
      piece.display !== undefined && piece.display.length === len
        ? piece.display.slice(0, left)
        : undefined;
    left = 0;
    return [{ ...piece, text, ...(display !== undefined ? { display } : {}) }];
  });
}

export function middleOf(pieces: readonly Piece[], from: number, to: number): readonly Piece[] {
  let skip = from;
  return headOf(pieces, to).flatMap((piece): Piece[] => {
    const len = piece.text.length;
    if (skip >= len) {
      skip -= len;
      return [];
    }
    if (skip <= 0) return [piece];
    const text = piece.text.slice(skip);
    const display =
      piece.display !== undefined && piece.display.length === len
        ? piece.display.slice(skip)
        : undefined;
    skip = 0;
    return [{ ...piece, text, ...(display !== undefined ? { display } : {}) }];
  });
}
