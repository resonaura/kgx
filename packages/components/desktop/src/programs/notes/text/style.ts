/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { indexOf, isCaret, partOf, rangeOf, textBlocksIn } from './choice.js';
import { MOST_INDENT, splice } from './edit.js';
import { blockText, lengthOf, marksAt, markRuns, sliceRuns, withMark } from './runs.js';
import {
  isList,
  tableBlock,
  textBlock,
  type Alignment,
  type Block,
  type Draft,
  type Kind,
  type Marks,
  type TextBlock,
  type Toggle,
} from './types.js';

/** Changes the lines of text that are chosen. */
export function changeLines(draft: Draft, change: (block: TextBlock) => TextBlock): Draft {
  const { first, last } = rangeOf(draft);
  return {
    ...draft,
    blocks: draft.blocks.map((block, index) =>
      block.type === 'text' && index >= first && index <= last ? change(block) : block,
    ),
  };
}

/** The look of what is chosen: a mark counts when all of it has it. */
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
    for (const key of ['bold', 'italic', 'underline', 'strike', 'highlight', 'link'] as const) {
      if (common[key] !== marks[key]) next = withMark(next, key, undefined);
    }
    return next;
  }, first);
}

/** Changes the look of what is chosen, or of what is written next. */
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

export function toggle(draft: Draft, key: Toggle): Draft {
  const on = chosenMarks(draft)[key] === true;
  return restyle(draft, (marks) => withMark(marks, key, on ? undefined : true));
}

/** The kind that all chosen lines have. */
export function chosenKind(draft: Draft): Kind | null {
  const [first, ...more] = textBlocksIn(draft);
  return first && more.every(({ kind }) => kind === first.kind) ? first.kind : null;
}

/** Gives the chosen lines a kind; a list that they are already becomes plain lines. */
export function setKind(draft: Draft, kind: Kind): Draft {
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

export const indent = (draft: Draft, by: -1 | 1): Draft =>
  changeLines(draft, (block) => ({
    ...block,
    indent: Math.max(0, Math.min(MOST_INDENT, block.indent + by)),
  }));

/** The items of a list around one of them, as its first and its last index. */
function listAround(blocks: readonly Block[], index: number): readonly [number, number] {
  const isItem = (block: Block | undefined): boolean =>
    block?.type === 'text' && block.kind === 'check';
  let [first, last] = [index, index];
  while (isItem(blocks[first - 1])) first -= 1;
  while (isItem(blocks[last + 1])) last += 1;
  return [first, last];
}

/** Puts what is done below what is not. An item takes along those that are further in. */
export function sortChecked(blocks: readonly Block[], index: number): readonly Block[] {
  const [first, last] = listAround(blocks, index);
  const items = blocks
    .slice(first, last + 1)
    .filter((block): block is TextBlock => block.type === 'text');
  const order = (part: readonly TextBlock[]): readonly TextBlock[] => {
    const [top] = part;
    if (!top) return [];
    const level = Math.min(...part.map((item) => item.indent));
    const groups: TextBlock[][] = [];
    for (const item of part) {
      if (item.indent === level || groups.length === 0) groups.push([item]);
      else groups.at(-1)?.push(item);
    }
    const sorted = groups.map(([head, ...inner]) => (head ? [head, ...order(inner)] : []));
    return [
      ...sorted.filter(([head]) => !head?.checked),
      ...sorted.filter(([head]) => head?.checked),
    ].flat();
  };
  return splice(blocks, first, items.length, ...order(items));
}

/** Ticks items off, or opens them again when all of them are done. */
export function check(draft: Draft, ids: readonly string[], sorted: boolean): Draft {
  const items = draft.blocks.filter(
    (block): block is TextBlock =>
      block.type === 'text' && block.kind === 'check' && ids.includes(block.id),
  );
  const [top] = items;
  if (!top) return draft;
  const checked = !items.every((item) => item.checked);
  const blocks = draft.blocks.map((block) =>
    block.type === 'text' && items.includes(block) ? { ...block, checked } : block,
  );
  return { ...draft, blocks: sorted ? sortChecked(blocks, indexOf(blocks, top.id)) : blocks };
}

/** Puts a block of its own below the caret, with a line after it to go on in. */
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

export const insertTable = (draft: Draft): Draft =>
  insertObject(
    draft,
    tableBlock([
      ['', ''],
      ['', ''],
    ]),
  );

const STARTS: readonly (readonly [RegExp, Kind])[] = [
  [/^[*•] $/, 'bullet'],
  [/^[-–] $/, 'dash'],
  [/^1[.)] $/, 'number'],
  [/^\[ ?\] $/, 'check'],
  [/^# $/, 'title'],
  [/^## $/, 'heading'],
  [/^### $/, 'subheading'],
];

/** Makes a list or a heading of a line that begins as one; `null` where it does not. */
export function autoformat(draft: Draft): Draft | null {
  const { block: id, at } = draft.choice.head;
  const index = indexOf(draft.blocks, id);
  const block = draft.blocks[index];
  if (!isCaret(draft.choice) || block?.type !== 'text' || block.kind !== 'body') return null;
  const start = blockText(block).slice(0, at);
  const kind = STARTS.find(([sign]) => sign.test(start))?.[1];
  if (!kind) return null;
  const next: TextBlock = { ...block, kind, runs: sliceRuns(block.runs, at) };
  const spot = { block: id, at: 0 };
  return {
    blocks: splice(draft.blocks, index, 1, next),
    choice: { anchor: spot, head: spot },
  };
}

const ADDRESS = /(?:^|\s)((?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)\]])([.,;:!?)\]]*)$/i;

/** Makes a link of the address that was just written before the caret; `null` where there is none. */
export function autolink(draft: Draft): Draft | null {
  const { block: id, at } = draft.choice.head;
  const block = draft.blocks[indexOf(draft.blocks, id)];
  if (!isCaret(draft.choice) || block?.type !== 'text' || block.kind === 'mono') return null;
  const before = blockText(block).slice(0, at);
  const written = before.trimEnd();
  const [, address, after = ''] = ADDRESS.exec(written) ?? [];
  if (address === undefined) return null;
  const to = written.length - after.length;
  const from = to - address.length;
  if (marksAt(block.runs, from + 1).link !== undefined) return null;
  const link = /^www\./i.test(address) ? `https://${address}` : address;
  const runs = markRuns(block.runs, from, to, (marks) => withMark(marks, 'link', link));
  return {
    ...draft,
    blocks: draft.blocks.map((one) => (one === block ? { ...block, runs } : one)),
    // What is written next is no part of it.
    next: withMark(marksAt(block.runs, at), 'link', undefined),
  };
}
