/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { indexOf, isCaret, partOf, rangeOf, textBlocksIn } from './choice.js';
import { MOST_INDENT, splice } from './edit.js';
import { blockText, lengthOf, MARK_KEYS, markRuns, marksAt, sliceRuns, withMark } from './runs.js';
import {
  isList,
  ruleBlock,
  tableBlock,
  textBlock,
  type Alignment,
  type Block,
  type BlockKind,
  type Draft,
  type FontFamily,
  type Highlight,
  type LineSpacing,
  type Marks,
  type TextBlock,
  type TextColor,
  type Toggle,
} from './types.js';

export function changeLines(draft: Draft, change: (block: TextBlock) => TextBlock): Draft {
  const { first, last } = rangeOf(draft);
  return {
    ...draft,
    blocks: draft.blocks.map((block, index) =>
      block.type === 'text' && index >= first && index <= last ? change(block) : block,
    ),
  };
}

/** Marks common across the selection (or at caret / pending next marks). */
export function chosenMarks(draft: Draft): Marks {
  if (draft.next) return draft.next;
  const range = rangeOf(draft);
  if (isCaret(draft.choice)) {
    const block = draft.blocks[range.first];
    return block?.type === 'text' ? marksAt(block.runs, range.from.at) : {};
  }
  const all = draft.blocks.flatMap((block, index) => {
    const part = partOf(range, index, block);
    return part && block.type === 'text' ? sliceRuns(block.runs, ...part) : [];
  });
  const [first, ...more] = all.map(({ marks }) => marks);
  if (!first) return {};
  return more.reduce<Marks>((common, marks) => {
    let next = common;
    for (const key of MARK_KEYS) {
      if (common[key] !== marks[key]) next = withMark(next, key, undefined);
    }
    return next;
  }, first);
}

export function restyle(draft: Draft, change: (marks: Marks) => Marks): Draft {
  if (isCaret(draft.choice)) return { ...draft, next: change(chosenMarks(draft)) };
  const range = rangeOf(draft);
  return {
    ...draft,
    blocks: draft.blocks.map((block, index) => {
      const part = partOf(range, index, block);
      if (!part || block.type !== 'text') return block;
      return { ...block, runs: markRuns(block.runs, part[0], part[1], change) };
    }),
  };
}

export function toggleMark(draft: Draft, key: Toggle): Draft {
  const on = chosenMarks(draft)[key] === true;
  return restyle(draft, (marks) => withMark(marks, key, on ? undefined : true));
}

export const setFontFamily = (draft: Draft, font: FontFamily | undefined): Draft =>
  restyle(draft, (marks) => withMark(marks, 'font', font));

export const setFontSize = (draft: Draft, size: number | undefined): Draft =>
  restyle(draft, (marks) => withMark(marks, 'size', size));

export const setTextColor = (draft: Draft, color: TextColor): Draft =>
  restyle(draft, (marks) => {
    const clean = withMark(marks, 'customColor', undefined);
    return withMark(clean, 'color', color === 'default' ? undefined : color);
  });

export const setHighlight = (draft: Draft, highlight: Highlight | undefined): Draft =>
  restyle(draft, (marks) => withMark(marks, 'highlight', highlight));

export const clearFormatting = (draft: Draft): Draft => restyle(draft, () => ({}));

export function chosenKind(draft: Draft): BlockKind | null {
  const [first, ...more] = textBlocksIn(draft);
  return first && more.every(({ kind }) => kind === first.kind) ? first.kind : null;
}

export function chosenAlignment(draft: Draft): Alignment {
  return textBlocksIn(draft)[0]?.align ?? 'left';
}

export function chosenSpacing(draft: Draft, fallback: LineSpacing = 1.4): LineSpacing {
  return textBlocksIn(draft)[0]?.spacing ?? fallback;
}

export function setKind(draft: Draft, kind: BlockKind): Draft {
  const next = isList(kind) && chosenKind(draft) === kind ? 'body' : kind;
  return changeLines(draft, (block) => ({
    ...block,
    kind: next,
    checked: next === 'check' && block.checked,
    indent: isList(next) || next === 'body' ? block.indent : 0,
  }));
}

export function toggleQuote(draft: Draft): Draft {
  const on = textBlocksIn(draft).every(({ quote }) => quote);
  return changeLines(draft, (block) => ({ ...block, quote: !on }));
}

export const align = (draft: Draft, how: Alignment): Draft =>
  changeLines(draft, (block) => ({ ...block, align: how }));

export const setSpacing = (draft: Draft, spacing: LineSpacing): Draft =>
  changeLines(draft, (block) => ({ ...block, spacing }));

export const indentRich = (draft: Draft, by: -1 | 1): Draft =>
  changeLines(draft, (block) => ({
    ...block,
    indent: Math.max(0, Math.min(MOST_INDENT, block.indent + by)),
  }));

export function toggleCheck(draft: Draft, ids: readonly string[]): Draft {
  const items = draft.blocks.filter(
    (block): block is TextBlock =>
      block.type === 'text' && block.kind === 'check' && ids.includes(block.id),
  );
  if (items.length === 0) return draft;
  const checked = !items.every((item) => item.checked);
  const blocks = draft.blocks.map((block) =>
    block.type === 'text' && items.includes(block) ? { ...block, checked } : block,
  );
  return { ...draft, blocks };
}

export function insertObject(draft: Draft, block: Block): Draft {
  const { last } = rangeOf(draft);
  const here = draft.blocks[last];
  const empty = here?.type === 'text' && lengthOf(here) === 0 && last > 0;
  const next = draft.blocks[last + 1];
  const line = next?.type === 'text' ? null : textBlock('body');
  const blocks = splice(
    draft.blocks,
    empty ? last : last + 1,
    empty ? 1 : 0,
    block,
    ...(line ? [line] : []),
  );
  const spot = { block: line?.id ?? next?.id ?? block.id, at: 0 };
  return { blocks, choice: { anchor: spot, head: spot } };
}

export const insertTable = (draft: Draft, rows = 3, cols = 3): Draft =>
  insertObject(
    draft,
    tableBlock(
      Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => (r === 0 ? `Column ${c + 1}` : '')),
      ),
      true,
    ),
  );

export const insertRule = (draft: Draft): Draft => insertObject(draft, ruleBlock());

const STARTS: readonly (readonly [RegExp, BlockKind])[] = [
  [/^[*•] $/, 'bullet'],
  [/^[-–] $/, 'dash'],
  [/^1[.)] $/, 'number'],
  [/^\[ ?\] $/, 'check'],
  [/^# $/, 'title'],
  [/^## $/, 'heading'],
  [/^### $/, 'subheading'],
  [/^#### $/, 'h3'],
];

/** Converts leading Markdown shortcuts (`# `, `- `, `1. `, `[] `) in rich mode on Space. */
export function autoformatRich(draft: Draft): Draft | null {
  const { block: id, at } = draft.choice.head;
  const index = indexOf(draft.blocks, id);
  const block = draft.blocks[index];
  if (!isCaret(draft.choice) || block?.type !== 'text' || block.kind !== 'body') return null;
  const start = blockText(block).slice(0, at);
  const kind = STARTS.find(([pattern]) => pattern.test(start))?.[1];
  if (!kind) return null;
  const next: TextBlock = { ...block, kind, runs: sliceRuns(block.runs, at) };
  const spot = { block: id, at: 0 };
  return {
    blocks: splice(draft.blocks, index, 1, next),
    choice: { anchor: spot, head: spot },
  };
}
