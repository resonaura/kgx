/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { blockText } from './runs.js';
import type { Block, DocumentMode } from './types.js';

export interface OutlineItem {
  readonly blockId: string;
  readonly line: number;
  readonly label: string;
  readonly level: number;
  readonly kind: 'heading' | 'function' | 'type' | 'section';
}

export interface DocumentStats {
  readonly lines: number;
  readonly paragraphs: number;
  readonly words: number;
  readonly characters: number;
  readonly nonWhitespace: number;
  readonly readingMinutes: number;
}

const RICH_LEVELS: Readonly<Record<string, number>> = {
  title: 1,
  heading: 2,
  subheading: 3,
  h3: 4,
};

const CODE_SYMBOLS: readonly (readonly [RegExp, OutlineItem['kind'], number])[] = [
  [/^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, 'type', 1],
  [/^\s*(?:export\s+)?(?:interface|type)\s+([A-Za-z_$][\w$]*)/, 'type', 1],
  [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait|mod)\s+([A-Za-z_]\w*)/, 'type', 1],
  [/^\s*impl(?:<[^>]+>)?\s+([A-Za-z_][\w:<> ]*)/, 'section', 1],
  [/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/, 'function', 2],
  [/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/, 'function', 2],
  [/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/, 'function', 2],
  [/^\s*func\s+(?:\([^)]+\)\s*)?([A-Za-z_]\w*)/, 'function', 2],
  [/^\s*export\s+const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(/, 'function', 2],
  [/^\s*\[([\w.-]+)\]\s*$/, 'section', 1],
  [/^\s*(?:CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW|FUNCTION)\s+)([\w."`]+)/i, 'section', 1],
];

/** Extracts navigable outline entries for rich text, Markdown, or source code documents. */
export function extractOutline(
  blocks: readonly Block[],
  mode: DocumentMode,
  language?: string,
): readonly OutlineItem[] {
  const items: OutlineItem[] = [];
  if (mode === 'rich') {
    for (let i = 0; i < blocks.length; i += 1) {
      const block = blocks[i];
      if (!block || block.type !== 'text') continue;
      const level = RICH_LEVELS[block.kind];
      if (!level) continue;
      const label = blockText(block).trim();
      if (label !== '') {
        items.push({ blockId: block.id, line: i + 1, label, level, kind: 'heading' });
      }
    }
    return items;
  }

  let inFence = false;
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    if (!block || block.type !== 'text') continue;
    const text = blockText(block);
    if (language === 'markdown') {
      if (/^\s*```/.test(text)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      const heading = /^(#{1,6})\s+(.+?)\s*#*$/.exec(text);
      if (heading?.[1] && heading[2]) {
        items.push({
          blockId: block.id,
          line: i + 1,
          label: heading[2],
          level: heading[1].length,
          kind: 'heading',
        });
      }
      continue;
    }

    for (const [pattern, kind, level] of CODE_SYMBOLS) {
      const match = pattern.exec(text);
      if (match?.[1]) {
        items.push({
          blockId: block.id,
          line: i + 1,
          label: match[1].trim(),
          level,
          kind,
        });
        break;
      }
    }
  }
  return items;
}

/** Computes live word, line, paragraph, character and reading-time statistics. */
export function documentStats(blocks: readonly Block[]): DocumentStats {
  let words = 0;
  let characters = 0;
  let nonWhitespace = 0;
  let paragraphs = 0;
  for (const block of blocks) {
    const text =
      block.type === 'text'
        ? blockText(block)
        : block.type === 'table'
          ? block.rows.map((row) => row.join(' ')).join('\n')
          : '';
    characters += text.length;
    const trimmed = text.trim();
    if (trimmed !== '') {
      paragraphs += 1;
      const tokens = trimmed.match(/[\p{L}\p{N}_'-]+/gu);
      words += tokens ? tokens.length : 0;
      nonWhitespace += text.replace(/\s/g, '').length;
    }
  }
  return {
    lines: blocks.length,
    paragraphs,
    words,
    characters,
    nonWhitespace,
    readingMinutes: Math.max(1, Math.ceil(words / 220)),
  };
}
