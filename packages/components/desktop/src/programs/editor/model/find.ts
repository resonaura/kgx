/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { caret } from './choice.js';
import { blockText, joinRuns, marksAt, sliceRuns } from './runs.js';
import type { Block, Draft } from './types.js';

export interface FindOptions {
  readonly query: string;
  readonly caseSensitive: boolean;
  readonly wholeWord: boolean;
  readonly regex: boolean;
}

export interface FindHit {
  readonly block: string;
  readonly blockIndex: number;
  readonly from: number;
  readonly to: number;
}

const MAX_HITS = 2000;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Builds a safe global RegExp for search; returns `null` when empty or invalid regex. */
export function buildFindRegex(options: FindOptions): RegExp | null {
  if (options.query === '') return null;
  let source = options.regex ? options.query : escapeRegex(options.query);
  if (options.wholeWord) source = `\\b(?:${source})\\b`;
  const flags = options.caseSensitive ? 'gu' : 'giu';
  try {
    return new RegExp(source, flags);
  } catch {
    return null;
  }
}

/** Finds all matches across text blocks, preserving exact block & character offsets. */
export function findHits(blocks: readonly Block[], options: FindOptions): readonly FindHit[] {
  const pattern = buildFindRegex(options);
  if (!pattern) return [];
  const hits: FindHit[] = [];
  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
    const block = blocks[blockIndex];
    if (!block || block.type !== 'text') continue;
    const text = blockText(block);
    pattern.lastIndex = 0;
    let match = pattern.exec(text);
    while (match && hits.length < MAX_HITS) {
      const length = match[0].length;
      if (length > 0) {
        hits.push({
          block: block.id,
          blockIndex,
          from: match.index,
          to: match.index + length,
        });
      } else {
        pattern.lastIndex += 1;
      }
      match = pattern.exec(text);
    }
  }
  return hits;
}

/** Replaces a single hit cleanly while preserving inline formatting at the hit location. */
export function replaceHit(draft: Draft, hit: FindHit, replacement: string): Draft {
  const blocks = draft.blocks.map((block) => {
    if (block.id !== hit.block || block.type !== 'text') return block;
    const marks = marksAt(block.runs, hit.from + 1);
    const runs = joinRuns(
      sliceRuns(block.runs, 0, hit.from),
      replacement === '' ? [] : [{ text: replacement, marks }],
      sliceRuns(block.runs, hit.to),
    );
    return { ...block, runs };
  });
  return {
    blocks,
    choice: caret({ block: hit.block, at: hit.from + replacement.length }),
  };
}

/** Replaces all matches in the document in one atomic undoable step. */
export function replaceAllHits(
  draft: Draft,
  options: FindOptions,
  replacement: string,
): { readonly draft: Draft; readonly count: number } {
  const hits = findHits(draft.blocks, options);
  if (hits.length === 0) return { draft, count: 0 };
  const byBlock = new Map<string, FindHit[]>();
  for (const hit of hits) {
    const list = byBlock.get(hit.block) ?? [];
    list.push(hit);
    byBlock.set(hit.block, list);
  }
  const blocks = draft.blocks.map((block) => {
    if (block.type !== 'text') return block;
    const blockHits = byBlock.get(block.id);
    if (!blockHits || blockHits.length === 0) return block;
    let runs = block.runs;
    // Apply right-to-left so earlier indices remain valid
    for (let i = blockHits.length - 1; i >= 0; i -= 1) {
      const hit = blockHits[i]!;
      const marks = marksAt(runs, hit.from + 1);
      runs = joinRuns(
        sliceRuns(runs, 0, hit.from),
        replacement === '' ? [] : [{ text: replacement, marks }],
        sliceRuns(runs, hit.to),
      );
    }
    return { ...block, runs };
  });
  return { draft: { ...draft, blocks }, count: hits.length };
}
