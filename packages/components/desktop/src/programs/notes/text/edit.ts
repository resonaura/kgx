/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  caret,
  indexOf,
  isCaret,
  letterBefore,
  rangeOf,
  stepFrom,
  type Range,
  type Step,
} from './choice.js';
import { blockText, joinRuns, lengthOf, marksAt, sliceRuns } from './runs.js';
import { isList, textBlock, type Block, type Draft, type Spot, type TextBlock } from './types.js';

export const MOST_INDENT = 6;

/** Puts blocks in the place of some others. */
export const splice = (
  blocks: readonly Block[],
  from: number,
  count: number,
  ...put: readonly Block[]
): readonly Block[] => [...blocks.slice(0, from), ...put, ...blocks.slice(from + count)];

const at = (blocks: readonly Block[], spot: Spot): Draft => ({ blocks, choice: caret(spot) });

function without(blocks: readonly Block[], { from, to, first, last }: Range): Draft {
  const [head, tail] = [blocks[first], blocks[last]];
  if (!head || !tail) return at(blocks, from);
  if (head.type === 'text' && tail.type === 'text') {
    const runs = joinRuns(sliceRuns(head.runs, 0, from.at), sliceRuns(tail.runs, to.at));
    return at(splice(blocks, first, last - first + 1, { ...head, runs }), from);
  }
  const before: Block[] =
    head.type === 'text'
      ? [{ ...head, runs: sliceRuns(head.runs, 0, from.at) }]
      : from.at === 1
        ? [head]
        : [];
  const after: Block[] =
    tail.type === 'text'
      ? [{ ...tail, runs: sliceRuns(tail.runs, to.at) }]
      : to.at === 0
        ? [tail]
        : [];
  const [first0] = before;
  const [after0] = after;
  // There is always a line to write in where something was taken away.
  const line = textBlock('body');
  const middle = first0?.type === 'text' || after0?.type === 'text' ? [] : [line];
  const next = splice(blocks, first, last - first + 1, ...before, ...middle, ...after);
  if (first0?.type === 'text') return at(next, from);
  return at(next, { block: after0?.type === 'text' ? after0.id : line.id, at: 0 });
}

/** Takes away what is chosen. */
export function removeChosen(draft: Draft): Draft {
  if (isCaret(draft.choice)) return draft;
  return { ...without(draft.blocks, rangeOf(draft)), ...(draft.next ? { next: draft.next } : {}) };
}

/** Makes sure that there is a line of text at the caret, beside a table or a file. */
function onText(draft: Draft): Draft {
  const index = indexOf(draft.blocks, draft.choice.head.block);
  const block = draft.blocks[index];
  if (!block || block.type === 'text') return draft;
  const line = textBlock('body');
  const place = draft.choice.head.at === 0 ? index : index + 1;
  return at(splice(draft.blocks, place, 0, line), { block: line.id, at: 0 });
}

function current(draft: Draft): readonly [TextBlock, number, number] | null {
  const { block: id, at: place } = draft.choice.head;
  const index = indexOf(draft.blocks, id);
  const block = draft.blocks[index];
  return block?.type === 'text' ? [block, index, place] : null;
}

function insertLine(given: Draft, text: string): Draft {
  const draft = onText(removeChosen(given));
  const here = current(draft);
  if (!here || text === '') return draft;
  const [block, index, place] = here;
  const marks = draft.next ?? marksAt(block.runs, place);
  const runs = joinRuns(
    sliceRuns(block.runs, 0, place),
    [{ text, marks }],
    sliceRuns(block.runs, place),
  );
  return at(splice(draft.blocks, index, 1, { ...block, runs }), {
    block: block.id,
    at: place + text.length,
  });
}

/** A new line. An empty item ends its list, and only lists, quotes and code go on in it. */
export function breakLine(given: Draft): Draft {
  const draft = onText(removeChosen(given));
  const here = current(draft);
  if (!here) return draft;
  const [block, index, place] = here;
  if (lengthOf(block) === 0 && (isList(block.kind) || block.quote)) return plainer(draft);
  const goesOn = isList(block.kind) || block.kind === 'mono';
  const next: TextBlock = {
    ...textBlock(goesOn ? block.kind : 'body', sliceRuns(block.runs, place)),
    indent: block.indent,
    quote: block.quote,
    align: block.align,
  };
  const before = { ...block, runs: sliceRuns(block.runs, 0, place) };
  return at(splice(draft.blocks, index, 1, before, next), { block: next.id, at: 0 });
}

/** One step from an item far in to a plain line. */
function plainer(draft: Draft): Draft {
  const here = current(draft);
  if (!here) return draft;
  const [block, index] = here;
  const next: TextBlock =
    block.indent > 0
      ? { ...block, indent: block.indent - 1 }
      : isList(block.kind)
        ? { ...block, kind: 'body', checked: false }
        : { ...block, quote: false };
  return { ...draft, blocks: splice(draft.blocks, index, 1, next) };
}

/** Writes at the caret, or over what is chosen. */
export function insertText(draft: Draft, text: string): Draft {
  const [first = '', ...more] = text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  return more.reduce((now, line) => insertLine(breakLine(now), line), insertLine(draft, first));
}

/** Puts in copied blocks. The first and the last one join the line they come into. */
export function insertBlocks(given: Draft, copied: readonly Block[]): Draft {
  const draft = onText(removeChosen(given));
  const here = current(draft);
  const [first] = copied;
  if (!here || !first) return draft;
  const [block, index, place] = here;
  const fresh = copied.map((entry) => ({ ...entry, id: textBlock('body').id }));
  const before = sliceRuns(block.runs, 0, place);
  const after = sliceRuns(block.runs, place);
  if (first.type === 'text' && copied.length === 1) {
    const runs = joinRuns(before, first.runs, after);
    return at(splice(draft.blocks, index, 1, { ...block, runs }), {
      block: block.id,
      at: place + lengthOf(first),
    });
  }
  const [head, ...rest] = fresh;
  const empty = lengthOf(block) === 0;
  const top: Block[] =
    head?.type === 'text' && !empty
      ? [{ ...block, runs: joinRuns(before, head.runs) }]
      : [...(empty ? [] : [{ ...block, runs: before }]), ...(head ? [head] : [])];
  const end = rest.at(-1);
  const middle = end ? rest.slice(0, -1) : [];
  const bottom: Block[] =
    end?.type === 'text'
      ? [{ ...end, runs: joinRuns(end.runs, after) }]
      : [...(end ? [end] : []), textBlock('body', after)];
  const last = bottom.at(-1);
  return at(splice(draft.blocks, index, 1, ...top, ...middle, ...bottom), {
    block: last?.id ?? block.id,
    at: end?.type === 'text' ? lengthOf(end) : 0,
  });
}

/** Deletes a letter, a word or the rest of a line, or what is chosen. */
export function erase(draft: Draft, step: Step, by: -1 | 1): Draft {
  if (!isCaret(draft.choice)) return removeChosen(draft);
  const spot = draft.choice.head;
  const here = current(draft);
  if (here && by < 0 && spot.at === 0) {
    const [block, index] = here;
    if (block.indent > 0 || isList(block.kind) || block.quote) return plainer(draft);
    const before = draft.blocks[index - 1];
    if (before && before.type !== 'text') {
      // An empty line goes first; then a table or a file is chosen before it goes.
      const blocks = lengthOf(block) === 0 ? splice(draft.blocks, index, 1) : draft.blocks;
      return {
        blocks,
        choice: { anchor: { block: before.id, at: 0 }, head: { block: before.id, at: 1 } },
      };
    }
  }
  const to = stepFrom(draft.blocks, spot, step, by);
  return removeChosen({ blocks: draft.blocks, choice: { anchor: spot, head: to } });
}

/** Takes back the last letters before the caret, as a keyboard does that corrects a word. */
export function takeBack(draft: Draft, count: number): Draft {
  const here = current(draft);
  if (!here || count <= 0) return draft;
  const [block, , place] = here;
  const from = Math.max(0, place - count);
  const start = from === 0 ? 0 : letterBefore(blockText(block), from + 1);
  return removeChosen({
    ...draft,
    choice: { anchor: { block: block.id, at: start }, head: { block: block.id, at: place } },
  });
}
