/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  caret,
  indexOf,
  isCaret,
  letterBefore,
  partOf,
  rangeOf,
  stepFrom,
  type Range,
  type Step,
} from './choice.js';
import {
  computeSmartEnter,
  convertIndentation,
  dedentPrefix,
  indentUnit,
  leadingWhitespace,
  toggleLineComments,
} from './indent.js';
import { blockText, joinRuns, lengthOf, marksAt, sliceRuns } from './runs.js';
import {
  isList,
  textBlock,
  type Block,
  type Draft,
  type IndentConfig,
  type Spot,
  type TextBlock,
} from './types.js';

export const MOST_INDENT = 8;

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
  const line = textBlock('body');
  const middle = first0?.type === 'text' || after0?.type === 'text' ? [] : [line];
  const next = splice(blocks, first, last - first + 1, ...before, ...middle, ...after);
  if (first0?.type === 'text') return at(next, from);
  return at(next, { block: after0?.type === 'text' ? after0.id : line.id, at: 0 });
}

export function removeChosen(draft: Draft): Draft {
  if (isCaret(draft.choice)) return draft;
  return { ...without(draft.blocks, rangeOf(draft)), ...(draft.next ? { next: draft.next } : {}) };
}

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

/** Rich-mode newline: continues lists, quotes and code blocks; resets headings to body. */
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
    ...(block.spacing ? { spacing: block.spacing } : {}),
  };
  const before = { ...block, runs: sliceRuns(block.runs, 0, place) };
  return at(splice(draft.blocks, index, 1, before, next), { block: next.id, at: 0 });
}

/** Code/plain-mode smart Enter: preserves indentation, opens blocks, expands bracket pairs. */
export function breakCodeLine(
  given: Draft,
  config: IndentConfig,
  language?: string,
  smartIndent = true,
): Draft {
  const draft = onText(removeChosen(given));
  const here = current(draft);
  if (!here) return draft;
  const [block, index, place] = here;
  const line = blockText(block);
  const result = computeSmartEnter(line, place, config, language, smartIndent);
  const updatedCurrent: TextBlock = {
    ...block,
    runs: result.beforeLine === '' ? [] : [{ text: result.beforeLine, marks: {} }],
  };
  if (result.insertedLines.length === 0) {
    return at(splice(draft.blocks, index, 1, updatedCurrent), {
      block: updatedCurrent.id,
      at: result.caretColumn,
    });
  }
  const added = result.insertedLines.map((text) => textBlock('mono', text));
  const target = added[result.caretLineOffset] ?? added[0]!;
  return at(splice(draft.blocks, index, 1, updatedCurrent, ...added), {
    block: target.id,
    at: result.caretColumn,
  });
}

export function insertText(draft: Draft, text: string): Draft {
  const [first = '', ...more] = text.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  return more.reduce((now, line) => insertLine(breakLine(now), line), insertLine(draft, first));
}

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

export function erase(draft: Draft, step: Step, by: -1 | 1): Draft {
  if (!isCaret(draft.choice)) return removeChosen(draft);
  const spot = draft.choice.head;
  const here = current(draft);
  if (here && by < 0 && spot.at === 0) {
    const [block, index] = here;
    if (block.indent > 0 || isList(block.kind) || block.quote) return plainer(draft);
    const before = draft.blocks[index - 1];
    if (before && before.type !== 'text') {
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

const EMPTY_PAIRS = new Set(['()', '[]', '{}', '""', "''", '``']);

/** Smart Backspace for code mode: deletes empty auto-closed pair or full space indent stop. */
export function smartBackspace(draft: Draft, config: IndentConfig, autoPairs: boolean): Draft {
  if (!isCaret(draft.choice)) return removeChosen(draft);
  const here = current(draft);
  if (!here) return erase(draft, 'letter', -1);
  const [block, index, place] = here;
  if (place === 0) return erase(draft, 'letter', -1);
  const text = blockText(block);
  if (autoPairs && place < text.length && EMPTY_PAIRS.has(text.slice(place - 1, place + 1))) {
    const nextText = text.slice(0, place - 1) + text.slice(place + 1);
    const nextBlock = { ...block, runs: nextText === '' ? [] : [{ text: nextText, marks: {} }] };
    return at(splice(draft.blocks, index, 1, nextBlock), { block: block.id, at: place - 1 });
  }
  const before = text.slice(0, place);
  if (!config.useTabs && before.length >= config.width && /^ +$/.test(before)) {
    const rem = before.length % config.width;
    const drop = rem === 0 ? config.width : rem;
    const nextText = text.slice(0, place - drop) + text.slice(place);
    const nextBlock = { ...block, runs: nextText === '' ? [] : [{ text: nextText, marks: {} }] };
    return at(splice(draft.blocks, index, 1, nextBlock), { block: block.id, at: place - drop });
  }
  return erase(draft, 'letter', -1);
}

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

/** Indents or outdents one or multiple selected code lines while keeping selection offsets valid. */
export function indentCodeLines(draft: Draft, config: IndentConfig, direction: -1 | 1): Draft {
  const range = rangeOf(draft);
  const unit = indentUnit(config);
  const single = isCaret(draft.choice);
  if (single && direction === 1) {
    return insertLine(draft, unit);
  }
  let anchorDelta = 0;
  let headDelta = 0;
  const nextBlocks = draft.blocks.map((block, idx) => {
    if (block.type !== 'text' || idx < range.first || idx > range.last) return block;
    const text = blockText(block);
    let nextText: string;
    if (direction === 1) {
      nextText = unit + text;
    } else {
      const lead = leadingWhitespace(text);
      if (lead === '') return block;
      const shorter = dedentPrefix(lead, config);
      nextText = shorter + text.slice(lead.length);
    }
    const delta = nextText.length - text.length;
    if (block.id === draft.choice.anchor.block) anchorDelta = delta;
    if (block.id === draft.choice.head.block) headDelta = delta;
    return { ...block, runs: nextText === '' ? [] : [{ text: nextText, marks: {} }] };
  });
  return {
    blocks: nextBlocks,
    choice: {
      anchor: {
        block: draft.choice.anchor.block,
        at: Math.max(0, draft.choice.anchor.at + anchorDelta),
      },
      head: {
        block: draft.choice.head.block,
        at: Math.max(0, draft.choice.head.at + headDelta),
      },
    },
  };
}

/** Toggles language-aware line comments on selected lines (or active line). */
export function commentCodeLines(draft: Draft, language?: string): Draft {
  const range = rangeOf(draft);
  const slice = draft.blocks.slice(range.first, range.last + 1);
  const texts = slice.map(blockText);
  const toggled = toggleLineComments(texts, language);
  const nextBlocks = draft.blocks.map((block, idx) => {
    if (block.type !== 'text' || idx < range.first || idx > range.last) return block;
    const text = toggled[idx - range.first] ?? '';
    return { ...block, runs: text === '' ? [] : [{ text, marks: {} }] };
  });
  return { ...draft, blocks: nextBlocks };
}

/** Duplicates active line or selected lines immediately below. */
export function duplicateLines(draft: Draft): Draft {
  const range = rangeOf(draft);
  const copies = draft.blocks
    .slice(range.first, range.last + 1)
    .map((block) => ({ ...block, id: textBlock('body').id }));
  const nextBlocks = splice(draft.blocks, range.last + 1, 0, ...copies);
  const lastCopy = copies.at(-1);
  if (!lastCopy) return draft;
  return at(nextBlocks, { block: lastCopy.id, at: lengthOf(lastCopy) });
}

/** Moves active line or selected lines up (`-1`) or down (`1`). */
export function moveLines(draft: Draft, direction: -1 | 1): Draft {
  const range = rangeOf(draft);
  if (direction === -1 && range.first === 0) return draft;
  if (direction === 1 && range.last >= draft.blocks.length - 1) return draft;
  const moving = draft.blocks.slice(range.first, range.last + 1);
  const withoutMoving = splice(draft.blocks, range.first, moving.length);
  const target = direction === -1 ? range.first - 1 : range.first + 1;
  return { ...draft, blocks: splice(withoutMoving, target, 0, ...moving) };
}

/** Sorts selected lines (or whole document when caret has no selection) alphabetically. */
export function sortLines(draft: Draft): Draft {
  const whole = isCaret(draft.choice);
  const range = whole ? { first: 0, last: draft.blocks.length - 1 } : rangeOf(draft);
  const part = draft.blocks.slice(range.first, range.last + 1);
  const sorted = [...part].sort((a, b) => blockText(a).localeCompare(blockText(b)));
  return { ...draft, blocks: splice(draft.blocks, range.first, part.length, ...sorted) };
}

/** Transforms text casing of the current selection (or active line when caret). */
export function transformCase(draft: Draft, mode: 'upper' | 'lower' | 'title'): Draft {
  const apply = (text: string): string => {
    if (mode === 'upper') return text.toUpperCase();
    if (mode === 'lower') return text.toLowerCase();
    return text.replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());
  };
  const range = rangeOf(draft);
  const single = isCaret(draft.choice);
  const blocks = draft.blocks.map((block, index) => {
    if (block.type !== 'text' || index < range.first || index > range.last) return block;
    const [from, to] = single ? [0, lengthOf(block)] : (partOf(range, index, block) ?? [0, 0]);
    const before = sliceRuns(block.runs, 0, from);
    const middle = sliceRuns(block.runs, from, to).map((run) => ({
      ...run,
      text: apply(run.text),
    }));
    const after = sliceRuns(block.runs, to);
    return { ...block, runs: joinRuns(before, middle, after) };
  });
  return { ...draft, blocks };
}

/** Re-indents every code line to match a new indentation config. */
export function reindentDocument(draft: Draft, fromWidth: number, target: IndentConfig): Draft {
  const converted = convertIndentation(draft.blocks.map(blockText), fromWidth, target);
  const blocks = draft.blocks.map((block, index) => {
    if (block.type !== 'text') return block;
    const text = converted[index] ?? '';
    return { ...block, runs: text === '' ? [] : [{ text, marks: {} }] };
  });
  return { ...draft, blocks };
}
