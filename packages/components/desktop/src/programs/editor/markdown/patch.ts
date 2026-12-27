/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  serializeAlert,
  serializeBlockquote,
  serializeCodeBlock,
  serializeFootnote,
  serializeHeading,
  serializeImage,
  serializeListItem,
  serializeTable,
  toggleInlineWrap,
} from '@kgx/ui';
import { caret, indexOf, isCaret, rangeOf } from '../model/choice.js';
import { insertText, splice } from '../model/edit.js';
import { blockText } from '../model/runs.js';
import { textBlock, type Block, type Draft, type TextBlock } from '../model/types.js';

export {
  serializeAlert,
  serializeBlockquote,
  serializeCodeBlock,
  serializeFootnote,
  serializeHeading,
  serializeImage,
  serializeListItem,
  serializeTable,
  toggleInlineWrap,
};

const toLineBlock = (text: string, reuse?: Block): TextBlock => {
  const runs = text === '' ? [] : [{ text, marks: {} }];
  if (reuse?.type === 'text') return { ...reuse, kind: 'mono', runs };
  return textBlock('mono', runs);
};

/**
 * Surgically replaces 1-based inclusive line range `[startLine, endLine]` in a Markdown code draft,
 * leaving every other line in the document untouched and preserving block IDs when counts match.
 */
export function patchMarkdownLines(
  draft: Draft,
  startLine: number,
  endLine: number,
  replacementLines: readonly string[],
  focus?: { readonly lineOffset: number; readonly column: number },
): Draft {
  const total = draft.blocks.length;
  const from = Math.max(0, Math.min(total, startLine - 1));
  const count = Math.max(0, Math.min(total - from, endLine - startLine + 1));
  const safeLines = replacementLines.length > 0 ? replacementLines : [''];
  const nextSlice = safeLines.map((line, idx) =>
    toLineBlock(line, idx < count ? draft.blocks[from + idx] : undefined),
  );
  const nextBlocks = splice(draft.blocks, from, count, ...nextSlice);
  const finalBlocks = nextBlocks.length > 0 ? nextBlocks : [textBlock('mono')];

  if (focus) {
    const targetIdx = Math.max(0, Math.min(finalBlocks.length - 1, from + focus.lineOffset));
    const target = finalBlocks[targetIdx]!;
    const len = target.type === 'text' ? blockText(target).length : 0;
    return {
      blocks: finalBlocks,
      choice: caret({ block: target.id, at: Math.max(0, Math.min(len, focus.column)) }),
    };
  }

  const headStillPresent = finalBlocks.some((b) => b.id === draft.choice.head.block);
  if (headStillPresent) return { blocks: finalBlocks, choice: draft.choice };
  const fallback = finalBlocks[Math.min(from, finalBlocks.length - 1)]!;
  return { blocks: finalBlocks, choice: caret({ block: fallback.id, at: 0 }) };
}

/** Inserts new Markdown block lines below `afterLine` (1-based; 0 appends at end). */
export function insertMarkdownBlockAfter(
  draft: Draft,
  afterLine: number,
  newLines: readonly string[],
): { readonly draft: Draft; readonly insertedStartLine: number } {
  const total = draft.blocks.length;
  const isSingleEmpty =
    total === 1 && draft.blocks[0]?.type === 'text' && blockText(draft.blocks[0]).trim() === '';
  if (isSingleEmpty) {
    const next = patchMarkdownLines(draft, 1, 1, newLines, { lineOffset: 0, column: 0 });
    return { draft: next, insertedStartLine: 1 };
  }
  const idx = afterLine <= 0 ? total : Math.max(0, Math.min(total, afterLine));
  const prevText = idx > 0 ? blockText(draft.blocks[idx - 1]!) : '';
  const nextText = idx < total ? blockText(draft.blocks[idx]!) : '';
  const leadBlank = idx > 0 && prevText.trim() !== '' ? [''] : [];
  const trailBlank = idx < total && nextText.trim() !== '' ? [''] : [];
  const toInsert = [...leadBlank, ...newLines, ...trailBlank].map((line) =>
    textBlock('mono', line),
  );
  const insertedStartLine = idx + leadBlank.length + 1;
  const targetBlock = toInsert[leadBlank.length] ?? toInsert[0]!;
  const blocks = splice(draft.blocks, idx, 0, ...toInsert);
  return {
    draft: { blocks, choice: caret({ block: targetBlock.id, at: 0 }) },
    insertedStartLine,
  };
}

/** Deletes 1-based inclusive line range `[startLine, endLine]` and collapses duplicate blank lines. */
export function deleteMarkdownLines(draft: Draft, startLine: number, endLine: number): Draft {
  const total = draft.blocks.length;
  const from = Math.max(0, Math.min(total - 1, startLine - 1));
  let end = Math.max(from, Math.min(total - 1, endLine - 1));
  if (end + 1 < total && blockText(draft.blocks[end + 1]!).trim() === '') end += 1;
  const remaining = splice(draft.blocks, from, end - from + 1);
  const blocks = remaining.length > 0 ? remaining : [textBlock('mono')];
  const focus = blocks[Math.min(from, blocks.length - 1)]!;
  return { blocks, choice: caret({ block: focus.id, at: 0 }) };
}

/** Toggles a GFM task checkbox (`- [ ]` <-> `- [x]`) on a 1-based source line. */
export function toggleTaskLine(draft: Draft, lineNumber: number): Draft {
  const idx = lineNumber - 1;
  const block = draft.blocks[idx];
  if (!block || block.type !== 'text') return draft;
  const raw = blockText(block);
  const toggled = raw.replace(
    /^(\s*[-*+]\s+\[)([ xX])(\])/,
    (_, pre: string, mark: string, post: string) => `${pre}${mark === ' ' ? 'x' : ' '}${post}`,
  );
  if (toggled === raw) return draft;
  return patchMarkdownLines(draft, lineNumber, lineNumber, [toggled]);
}

/** Toggles inline Markdown delimiters around the current selection (ResoMD toggle semantics). */
export function wrapMarkdownSelection(draft: Draft, before: string, after: string = before): Draft {
  const { choice, blocks } = draft;
  if (isCaret(choice)) {
    const idx = indexOf(blocks, choice.head.block);
    const block = blocks[idx];
    if (!block || block.type !== 'text') return draft;
    const inserted = insertText(draft, before + after);
    return {
      ...inserted,
      choice: caret({ block: block.id, at: choice.head.at + before.length }),
    };
  }

  const range = rangeOf(draft);
  if (range.first !== range.last) return draft;
  const block = blocks[range.first];
  if (!block || block.type !== 'text') return draft;
  const line = blockText(block);
  const selected = line.slice(range.from.at, range.to.at);

  const replacement =
    selected.startsWith(before) &&
    selected.endsWith(after) &&
    selected.length >= before.length + after.length
      ? selected.slice(before.length, selected.length - after.length)
      : `${before}${selected}${after}`;

  const nextLine = line.slice(0, range.from.at) + replacement + line.slice(range.to.at);
  const nextBlock = toLineBlock(nextLine, block);
  return {
    blocks: splice(blocks, range.first, 1, nextBlock),
    choice: {
      anchor: { block: nextBlock.id, at: range.from.at },
      head: { block: nextBlock.id, at: range.from.at + replacement.length },
    },
  };
}

/** Toggles a line prefix (e.g. `# `, `## `, `- `, `- [ ] `, `> `) across all selected lines. */
export function toggleMarkdownPrefix(draft: Draft, prefix: string): Draft {
  const range = rangeOf(draft);
  const blocks = [...draft.blocks];
  let allHave = true;
  for (let i = range.first; i <= range.last; i += 1) {
    const b = blocks[i];
    if (b?.type === 'text' && !blockText(b).startsWith(prefix)) {
      allHave = false;
      break;
    }
  }
  for (let i = range.first; i <= range.last; i += 1) {
    const b = blocks[i];
    if (!b || b.type !== 'text') continue;
    const raw = blockText(b);
    blocks[i] = toLineBlock(allHave ? raw.slice(prefix.length) : `${prefix}${raw}`, b);
  }
  const delta = allHave ? -prefix.length : prefix.length;
  const clamp = (id: string, at: number): number => {
    const b = blocks.find((item) => item.id === id);
    const len = b?.type === 'text' ? blockText(b).length : 0;
    return Math.max(0, Math.min(len, at + delta));
  };
  return {
    blocks,
    choice: {
      anchor: {
        block: draft.choice.anchor.block,
        at: clamp(draft.choice.anchor.block, draft.choice.anchor.at),
      },
      head: {
        block: draft.choice.head.block,
        at: clamp(draft.choice.head.block, draft.choice.head.at),
      },
    },
  };
}

/** Inserts a Markdown link `[selected](url)` or wraps caret selection cleanly. */
export function insertMarkdownLink(draft: Draft, url = 'https://'): Draft {
  const range = rangeOf(draft);
  if (isCaret(draft.choice)) {
    const inserted = insertText(draft, `[text](${url})`);
    const head = inserted.choice.head;
    return {
      ...inserted,
      choice: {
        anchor: { block: head.block, at: Math.max(0, head.at - url.length - 1) },
        head: { block: head.block, at: Math.max(0, head.at - 1) },
      },
    };
  }
  if (range.first === range.last) {
    const b = draft.blocks[range.first];
    if (b?.type === 'text') {
      const text = blockText(b);
      const selected = text.slice(range.from.at, range.to.at) || 'text';
      const piece = `[${selected}](${url})`;
      const nextLine = text.slice(0, range.from.at) + piece + text.slice(range.to.at);
      const nextBlock = toLineBlock(nextLine, b);
      const urlStart = range.from.at + selected.length + 3;
      return {
        blocks: splice(draft.blocks, range.first, 1, nextBlock),
        choice: {
          anchor: { block: nextBlock.id, at: urlStart },
          head: { block: nextBlock.id, at: urlStart + url.length },
        },
      };
    }
  }
  return insertText(draft, `[link](${url})`);
}
