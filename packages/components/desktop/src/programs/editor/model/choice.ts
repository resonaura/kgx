/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { blockText, lengthOf, sliceRuns } from './runs.js';
import type { Block, Choice, Draft, Spot, TextBlock } from './types.js';

export const indexOf = (blocks: readonly Block[], id: string): number =>
  blocks.findIndex((block) => block.id === id);

export const caret = (spot: Spot): Choice => ({ anchor: spot, head: spot });

export const isCaret = ({ anchor, head }: Choice): boolean =>
  anchor.block === head.block && anchor.at === head.at;

export interface Range {
  readonly from: Spot;
  readonly to: Spot;
  readonly first: number;
  readonly last: number;
}

/** Ordered selection range from top-most to bottom-most spot. */
export function rangeOf({ blocks, choice: { anchor, head } }: Draft): Range {
  const a = indexOf(blocks, anchor.block);
  const b = indexOf(blocks, head.block);
  const forward = a < b || (a === b && anchor.at <= head.at);
  return forward
    ? { from: anchor, to: head, first: a, last: b }
    : { from: head, to: anchor, first: b, last: a };
}

export function partOf(
  range: Range,
  index: number,
  block: Block,
): readonly [number, number] | null {
  if (index < range.first || index > range.last) return null;
  const from = index === range.first ? range.from.at : 0;
  const to = index === range.last ? range.to.at : lengthOf(block);
  return [from, to];
}

/** Clamps a draft's selection endpoints to valid block IDs and offsets. */
export function settled(draft: Draft): Draft {
  const [first] = draft.blocks;
  if (!first) return draft;
  const fit = (spot: Spot): Spot => {
    const block = draft.blocks.find(({ id }) => id === spot.block);
    if (!block) return { block: first.id, at: 0 };
    const at = Math.max(0, Math.min(spot.at, lengthOf(block)));
    return at === spot.at ? spot : { ...spot, at };
  };
  return { ...draft, choice: { anchor: fit(draft.choice.anchor), head: fit(draft.choice.head) } };
}

export function chosenBlocks(draft: Draft): readonly Block[] {
  if (isCaret(draft.choice)) return [];
  const range = rangeOf(draft);
  return draft.blocks.slice(range.first, range.last + 1).flatMap((block, offset): Block[] => {
    const [from, to] = partOf(range, range.first + offset, block) ?? [0, 0];
    if (block.type === 'text') return [{ ...block, runs: sliceRuns(block.runs, from, to) }];
    return from === 0 && to === 1 ? [block] : [];
  });
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const words = new Intl.Segmenter(undefined, { granularity: 'word' });

export function letterBefore(text: string, at: number): number {
  let before = 0;
  for (const { index } of graphemes.segment(text)) {
    if (index >= at) break;
    before = index;
  }
  return before;
}

export function letterAfter(text: string, at: number): number {
  for (const { index } of graphemes.segment(text)) if (index > at) return index;
  return text.length;
}

export function wordAt(text: string, at: number): readonly [number, number] {
  for (const { index, segment } of words.segment(text)) {
    if (at < index + segment.length) return [index, index + segment.length];
  }
  return [at, text.length];
}

function wordBefore(text: string, at: number): number {
  let before = 0;
  for (const { index, isWordLike } of words.segment(text)) {
    if (index >= at) break;
    if (isWordLike) before = index;
  }
  return before;
}

function wordAfter(text: string, at: number): number {
  for (const { index, segment, isWordLike } of words.segment(text)) {
    if (isWordLike && index + segment.length > at) return index + segment.length;
  }
  return text.length;
}

export type Step = 'letter' | 'word' | 'block' | 'all';

export function stepFrom(blocks: readonly Block[], spot: Spot, step: Step, by: -1 | 1): Spot {
  const edge = by < 0 ? blocks[0] : blocks.at(-1);
  if (step === 'all') return edge ? { block: edge.id, at: by < 0 ? 0 : lengthOf(edge) } : spot;
  const index = indexOf(blocks, spot.block);
  const block = blocks[index];
  if (!block) return spot;
  const end = by < 0 ? 0 : lengthOf(block);
  if (spot.at !== end) {
    if (step === 'block' || block.type !== 'text') return { ...spot, at: end };
    const text = blockText(block);
    const move = {
      letter: [letterBefore, letterAfter] as const,
      word: [wordBefore, wordAfter] as const,
    }[step];
    return { ...spot, at: move[by < 0 ? 0 : 1](text, spot.at) };
  }
  const next = blocks[index + by];
  if (!next) return spot;
  const at = by < 0 ? lengthOf(next) : 0;
  return step === 'word' && next.type === 'text'
    ? stepFrom(blocks, { block: next.id, at }, 'word', by)
    : { block: next.id, at };
}

export const textBlocksIn = (draft: Draft): readonly TextBlock[] => {
  const { first, last } = rangeOf(draft);
  return draft.blocks
    .slice(first, last + 1)
    .filter((block): block is TextBlock => block.type === 'text');
};

/** 1-based line and column of the caret plus selected character count. */
export function cursorPosition(draft: Draft): {
  readonly line: number;
  readonly column: number;
  readonly selectedChars: number;
  readonly selectedLines: number;
} {
  const line = Math.max(0, indexOf(draft.blocks, draft.choice.head.block)) + 1;
  const column = draft.choice.head.at + 1;
  if (isCaret(draft.choice)) {
    return { line, column, selectedChars: 0, selectedLines: 0 };
  }
  const range = rangeOf(draft);
  let selectedChars = 0;
  for (let i = range.first; i <= range.last; i += 1) {
    const block = draft.blocks[i];
    if (!block) continue;
    const part = partOf(range, i, block);
    if (part) selectedChars += Math.max(0, part[1] - part[0]);
    if (i < range.last) selectedChars += 1;
  }
  return { line, column, selectedChars, selectedLines: range.last - range.first + 1 };
}
