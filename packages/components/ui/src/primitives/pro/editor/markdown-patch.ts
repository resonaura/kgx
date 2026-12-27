/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AlertKind, ColumnAlign, MarkdownListKind } from './types.js';

/** Replaces 1-based inclusive line span `[startLine, endLine]` inside a Markdown string. */
export function patchSourceLines(
  source: string,
  startLine: number,
  endLine: number,
  replacementLines: readonly string[],
): string {
  const lines = source.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  const from = Math.max(0, Math.min(lines.length, startLine - 1));
  const count = Math.max(0, Math.min(lines.length - from, endLine - startLine + 1));
  const safe = replacementLines.length > 0 ? replacementLines : [''];
  return [...lines.slice(0, from), ...safe, ...lines.slice(from + count)].join('\n');
}

/** Inserts block lines below `afterLine` (1-based; 0 appends at end) with clean blank separation. */
export function insertSourceBlockAfter(
  source: string,
  afterLine: number,
  newLines: readonly string[],
): { readonly source: string; readonly insertedStartLine: number } {
  const lines = source.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  if (lines.length === 1 && (lines[0] ?? '').trim() === '') {
    return { source: newLines.join('\n'), insertedStartLine: 1 };
  }
  const idx = afterLine <= 0 ? lines.length : Math.max(0, Math.min(lines.length, afterLine));
  const leadBlank = idx > 0 && (lines[idx - 1] ?? '').trim() !== '' ? [''] : [];
  const trailBlank = idx < lines.length && (lines[idx] ?? '').trim() !== '' ? [''] : [];
  const insertedStartLine = idx + leadBlank.length + 1;
  const next = [
    ...lines.slice(0, idx),
    ...leadBlank,
    ...newLines,
    ...trailBlank,
    ...lines.slice(idx),
  ];
  return { source: next.join('\n'), insertedStartLine };
}

/** Deletes 1-based inclusive line span `[startLine, endLine]` collapsing an adjacent blank line. */
export function deleteSourceLines(source: string, startLine: number, endLine: number): string {
  const lines = source.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  const from = Math.max(0, Math.min(lines.length - 1, startLine - 1));
  let end = Math.max(from, Math.min(lines.length - 1, endLine - 1));
  if (end + 1 < lines.length && (lines[end + 1] ?? '').trim() === '') end += 1;
  const rest = [...lines.slice(0, from), ...lines.slice(end + 1)];
  return rest.length > 0 ? rest.join('\n') : '';
}

/** Flips `- [ ]` <-> `- [x]` on a 1-based source line inside a Markdown string. */
export function toggleSourceTaskLine(source: string, lineNumber: number): string {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const idx = lineNumber - 1;
  const raw = lines[idx];
  if (raw === undefined) return source;
  const toggled = raw.replace(
    /^(\s*[-*+]\s+\[)([ xX])(\])/,
    (_, pre: string, mark: string, post: string) => `${pre}${mark === ' ' ? 'x' : ' '}${post}`,
  );
  if (toggled === raw) return source;
  lines[idx] = toggled;
  return lines.join('\n');
}

export function serializeHeading(level: number, text: string): readonly string[] {
  const hashes = '#'.repeat(Math.max(1, Math.min(6, level)));
  return [`${hashes} ${text.replaceAll('\n', ' ')}`];
}

export function serializeListItem(
  listKind: MarkdownListKind,
  indent: number,
  marker: string,
  checked: boolean,
  text: string,
): readonly string[] {
  const pad = '  '.repeat(Math.max(0, Math.min(6, indent)));
  const clean = text.replaceAll('\n', ' ');
  if (listKind === 'check') return [`${pad}- [${checked ? 'x' : ' '}] ${clean}`];
  if (listKind === 'number') {
    const prefix = /^\d+[.)]$/.test(marker) ? marker : '1.';
    return [`${pad}${prefix} ${clean}`];
  }
  if (listKind === 'dash') return [`${pad}- ${clean}`];
  const bullet = marker === '*' || marker === '+' ? marker : '*';
  return [`${pad}${bullet} ${clean}`];
}

export function serializeBlockquote(lines: readonly string[]): readonly string[] {
  const safe = lines.length > 0 ? lines : [''];
  return safe.map((line) => (line === '' ? '>' : `> ${line}`));
}

export function serializeAlert(kind: AlertKind, lines: readonly string[]): readonly string[] {
  const safe = lines.length > 0 ? lines : [''];
  return [`> [!${kind.toUpperCase()}]`, ...safe.map((line) => (line === '' ? '>' : `> ${line}`))];
}

export function serializeCodeBlock(
  code: string,
  language?: string,
  fence = '```',
): readonly string[] {
  const lang = language?.trim() ?? '';
  const body = code === '' ? [''] : code.replaceAll('\r\n', '\n').split('\n');
  return [`${fence}${lang}`, ...body, fence];
}

const alignToken = (align: ColumnAlign): string =>
  align === 'center' ? ':---:' : align === 'right' ? '---:' : '---';

const escapeCell = (cell: string): string => cell.replaceAll('|', '\\|').replaceAll('\n', '<br>');

export function serializeTable(
  rows: readonly (readonly string[])[],
  alignments: readonly ColumnAlign[],
): readonly string[] {
  if (rows.length === 0) return [];
  const width = Math.max(1, ...rows.map((r) => r.length));
  const normalize = (row: readonly string[]): string =>
    `| ${Array.from({ length: width }, (_, i) => escapeCell(row[i] ?? '')).join(' | ')} |`;
  const sep = `| ${Array.from({ length: width }, (_, i) => alignToken(alignments[i] ?? 'left')).join(' | ')} |`;
  const [head = [], ...body] = rows;
  return [normalize(head), sep, ...body.map(normalize)];
}

export function serializeImage(alt: string, url: string, title?: string): readonly string[] {
  const cleanTitle = title?.trim();
  return [cleanTitle ? `![${alt}](${url} "${cleanTitle}")` : `![${alt}](${url})`];
}

export function serializeFootnote(label: string, text: string): readonly string[] {
  return [`[^${label.trim() || '1'}]: ${text.replaceAll('\n', ' ')}`];
}

/** Wraps/unwraps a selection range inside a plain string with exact ResoMD toggle semantics. */
export function toggleInlineWrap(
  text: string,
  start: number,
  end: number,
  before: string,
  after: string = before,
): { readonly text: string; readonly start: number; readonly end: number } {
  const lo = Math.max(0, Math.min(start, end));
  const hi = Math.max(lo, Math.min(text.length, Math.max(start, end)));
  const selected = text.slice(lo, hi);
  if (lo === hi) {
    return {
      text: text.slice(0, lo) + before + after + text.slice(hi),
      start: lo + before.length,
      end: lo + before.length,
    };
  }
  if (
    selected.startsWith(before) &&
    selected.endsWith(after) &&
    selected.length >= before.length + after.length
  ) {
    const inner = selected.slice(before.length, selected.length - after.length);
    return { text: text.slice(0, lo) + inner + text.slice(hi), start: lo, end: lo + inner.length };
  }
  const wrapped = `${before}${selected}${after}`;
  return {
    text: text.slice(0, lo) + wrapped + text.slice(hi),
    start: lo,
    end: lo + wrapped.length,
  };
}
