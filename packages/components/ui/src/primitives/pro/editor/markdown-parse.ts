/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  expandEmojiShortcodes,
  type AlertKind,
  type ColumnAlign,
  type DocMarks,
  type DocRun,
  type MarkdownBlock,
  type MarkdownListKind,
} from './types.js';

const INLINE =
  /`([^`\n]+)`|(\*\*|__)(?=\S)(.+?)\2|(\*|_)(?=\S)(.+?)\4|~~(.+?)~~|==(.+?)==|<u>(.+?)<\/u>|\[([^\]]+)\]\((https?:[^)\s]+|mailto:[^)\s]+)\)|\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\\([\\`*_~=[\]#>+-])/;

const FENCE_OPEN = /^\s*(`{3,}|~{3,})\s*([\w+-]*).*$/;
const RULE = /^\s*(?:---+|\*\*\*+|___+)\s*$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const LIST_ITEM = /^(\s*)(?:([-*+])\s+\[([ xX])\]|([-*+])|(\d+)[.)])\s+(.*)$/;
const ALERT_HEADER = /^\s*>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
const QUOTE_LINE = /^\s*>\s?(.*)$/;
const IMAGE_LINE = /^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/;
const FOOTNOTE_DEF = /^\[\^([^\]]+)\]:\s*(.*)$/;
const TABLE_LINE = /^\s*\|.*\|\s*$/;
const TABLE_SEP = /^\s*\|?[\s|:-]+\|?\s*$/;
const FOOTNOTE_REF = /\[\^([^\]]+)\]/g;

function sameMarks(a: DocMarks, b: DocMarks): boolean {
  const keysA = Object.keys(a) as (keyof DocMarks)[];
  const keysB = Object.keys(b) as (keyof DocMarks)[];
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => a[key] === b[key]);
}

function joinDocRuns(...lists: readonly (readonly DocRun[])[]): readonly DocRun[] {
  const out: DocRun[] = [];
  for (const list of lists) {
    for (const run of list) {
      if (run.text === '') continue;
      const last = out.at(-1);
      if (last && sameMarks(last.marks, run.marks)) {
        out[out.length - 1] = { text: last.text + run.text, marks: last.marks };
      } else {
        out.push(run);
      }
    }
  }
  return out;
}

function withDocMark<K extends keyof DocMarks>(
  marks: DocMarks,
  key: K,
  value: DocMarks[K] | undefined,
): DocMarks {
  if (value === undefined) {
    const { [key]: _, ...rest } = marks;
    return rest;
  }
  return { ...marks, [key]: value };
}

function parseInlineBase(text: string, marks: DocMarks = {}): readonly DocRun[] {
  const found = INLINE.exec(text);
  if (!found) return text === '' ? [] : [{ text, marks }];
  const [
    whole,
    code,
    ,
    bold,
    ,
    italic,
    strike,
    highlight,
    underline,
    name,
    link,
    wikiTarget,
    wikiAlias,
    escaped,
  ] = found;
  const inner = (part: string, next: DocMarks): readonly DocRun[] => parseInlineBase(part, next);
  const middle: readonly DocRun[] =
    code !== undefined
      ? [{ text: code, marks: withDocMark(marks, 'code', true) }]
      : bold !== undefined
        ? inner(bold, withDocMark(marks, 'bold', true))
        : italic !== undefined
          ? inner(italic, withDocMark(marks, 'italic', true))
          : strike !== undefined
            ? inner(strike, withDocMark(marks, 'strike', true))
            : highlight !== undefined
              ? inner(highlight, withDocMark(marks, 'highlight', 'gold'))
              : underline !== undefined
                ? inner(underline, withDocMark(marks, 'underline', true))
                : name !== undefined && link !== undefined
                  ? inner(name, withDocMark(marks, 'link', link))
                  : wikiTarget !== undefined
                    ? [
                        {
                          text: wikiAlias ?? wikiTarget,
                          marks: withDocMark(marks, 'link', `wiki:${wikiTarget.trim()}`),
                        },
                      ]
                    : [{ text: escaped ?? '', marks }];
  return joinDocRuns(
    [{ text: text.slice(0, found.index), marks }],
    middle,
    parseInlineBase(text.slice(found.index + whole.length), marks),
  );
}

/** Parses inline Markdown with GitHub emoji shortcodes, Obsidian `[[wikilinks]]`, and footnotes. */
export function readMarkdownInline(text: string, marks: DocMarks = {}): readonly DocRun[] {
  const expanded = expandEmojiShortcodes(text);
  const base = parseInlineBase(expanded, marks);
  const out: DocRun[] = [];
  for (const run of base) {
    if (run.marks.code || !run.text.includes('[^')) {
      out.push(run);
      continue;
    }
    let last = 0;
    FOOTNOTE_REF.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = FOOTNOTE_REF.exec(run.text)) !== null) {
      if (match.index > last) {
        out.push({ text: run.text.slice(last, match.index), marks: run.marks });
      }
      const label = match[1] ?? '';
      out.push({
        text: `[${label}]`,
        marks: withDocMark(withDocMark(run.marks, 'link', `#fn-${label}`), 'code', true),
      });
      last = match.index + match[0].length;
    }
    if (last < run.text.length) {
      out.push({ text: run.text.slice(last), marks: run.marks });
    }
  }
  return joinDocRuns(out);
}

function splitTableCells(line: string): readonly string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|').replaceAll('<br>', '\n'));
}

function parseTableAlignments(line: string, width: number): readonly ColumnAlign[] {
  const raw = line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());
  return Array.from({ length: width }, (_, index): ColumnAlign => {
    const token = raw[index] ?? '';
    const left = token.startsWith(':');
    const right = token.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    return 'left';
  });
}

function startsSpecialBlock(line: string): boolean {
  return (
    line.trim() === '' ||
    FENCE_OPEN.test(line) ||
    RULE.test(line) ||
    HEADING.test(line) ||
    LIST_ITEM.test(line) ||
    QUOTE_LINE.test(line) ||
    IMAGE_LINE.test(line) ||
    FOOTNOTE_DEF.test(line) ||
    TABLE_LINE.test(line)
  );
}

/**
 * Parses GFM + ResoMD + Obsidian Markdown into source-mapped blocks preserving exact 1-based
 * `[startLine, endLine]` ranges for surgical preview editing and bidirectional scroll sync.
 */
export function parseMarkdownDocument(source: string): readonly MarkdownBlock[] {
  const lines = source.replaceAll('\r\n', '\n').replaceAll('\r', '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const lineNo = i + 1;

    if (line.trim() === '') {
      i += 1;
      continue;
    }

    const fenceMatch = FENCE_OPEN.exec(line);
    if (fenceMatch?.[1]) {
      const fence = fenceMatch[1];
      const fenceChar = fence[0] ?? '`';
      const language = fenceMatch[2] || undefined;
      const codeLines: string[] = [];
      let endIdx = i;
      i += 1;
      while (i < lines.length) {
        const cur = lines[i] ?? '';
        const closeRe = new RegExp(`^\\s*${fenceChar}{${fence.length},}\\s*$`);
        if (closeRe.test(cur)) {
          endIdx = i;
          i += 1;
          break;
        }
        codeLines.push(cur);
        endIdx = i;
        i += 1;
      }
      blocks.push({
        id: `code-${lineNo}`,
        type: 'code',
        ...(language ? { language } : {}),
        fence,
        code: codeLines.join('\n'),
        startLine: lineNo,
        endLine: endIdx + 1,
      });
      continue;
    }

    if (TABLE_LINE.test(line)) {
      const startLine = lineNo;
      const rawRows: (readonly string[])[] = [];
      let sepLine: string | null = null;
      let endIdx = i;
      while (i < lines.length && TABLE_LINE.test(lines[i] ?? '')) {
        const cur = lines[i] ?? '';
        if (rawRows.length === 1 && sepLine === null && TABLE_SEP.test(cur)) {
          sepLine = cur;
        } else if (!TABLE_SEP.test(cur)) {
          rawRows.push(splitTableCells(cur));
        }
        endIdx = i;
        i += 1;
      }
      if (rawRows.length > 0) {
        const width = Math.max(1, ...rawRows.map((row) => row.length));
        const rows = rawRows.map((row) => Array.from({ length: width }, (_, c) => row[c] ?? ''));
        const alignments = sepLine
          ? parseTableAlignments(sepLine, width)
          : Array.from({ length: width }, (): ColumnAlign => 'left');
        blocks.push({
          id: `table-${startLine}`,
          type: 'table',
          rows,
          alignments,
          startLine,
          endLine: endIdx + 1,
        });
      }
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({
        id: `rule-${lineNo}`,
        type: 'rule',
        raw: line,
        startLine: lineNo,
        endLine: lineNo,
      });
      i += 1;
      continue;
    }

    const imgMatch = IMAGE_LINE.exec(line);
    if (imgMatch) {
      const alt = imgMatch[1] ?? '';
      const url = imgMatch[2] ?? '';
      const title = imgMatch[3];
      blocks.push({
        id: `img-${lineNo}`,
        type: 'image',
        alt,
        url,
        ...(title ? { title } : {}),
        startLine: lineNo,
        endLine: lineNo,
      });
      i += 1;
      continue;
    }

    const fnMatch = FOOTNOTE_DEF.exec(line);
    if (fnMatch?.[1]) {
      const text = fnMatch[2] ?? '';
      blocks.push({
        id: `fn-${lineNo}`,
        type: 'footnote',
        label: fnMatch[1],
        text,
        runs: readMarkdownInline(text),
        startLine: lineNo,
        endLine: lineNo,
      });
      i += 1;
      continue;
    }

    const alertMatch = ALERT_HEADER.exec(line);
    if (alertMatch?.[1]) {
      const kind = alertMatch[1].toLowerCase() as AlertKind;
      const startLine = lineNo;
      const bodyLines: string[] = [];
      let endIdx = i;
      i += 1;
      while (i < lines.length) {
        const q = QUOTE_LINE.exec(lines[i] ?? '');
        if (!q) break;
        bodyLines.push(q[1] ?? '');
        endIdx = i;
        i += 1;
      }
      blocks.push({
        id: `alert-${startLine}`,
        type: 'alert',
        kind,
        lines: bodyLines.length > 0 ? bodyLines : [''],
        runs: readMarkdownInline(bodyLines.join(' ').trim()),
        startLine,
        endLine: endIdx + 1,
      });
      continue;
    }

    if (QUOTE_LINE.test(line)) {
      const startLine = lineNo;
      const qLines: string[] = [];
      let endIdx = i;
      while (i < lines.length) {
        const cur = lines[i] ?? '';
        if (i > startLine - 1 && ALERT_HEADER.test(cur)) break;
        const q = QUOTE_LINE.exec(cur);
        if (!q) break;
        qLines.push(q[1] ?? '');
        endIdx = i;
        i += 1;
      }
      blocks.push({
        id: `quote-${startLine}`,
        type: 'blockquote',
        lines: qLines,
        runs: readMarkdownInline(qLines.join('\n')),
        startLine,
        endLine: endIdx + 1,
      });
      continue;
    }

    const headingMatch = HEADING.exec(line);
    if (headingMatch?.[1]) {
      const level = Math.min(6, Math.max(1, headingMatch[1].length)) as 1 | 2 | 3 | 4 | 5 | 6;
      const text = headingMatch[2] ?? '';
      blocks.push({
        id: `h-${lineNo}`,
        type: 'heading',
        level,
        text,
        runs: readMarkdownInline(text),
        startLine: lineNo,
        endLine: lineNo,
      });
      i += 1;
      continue;
    }

    const listMatch = LIST_ITEM.exec(line);
    if (listMatch) {
      const indentSpaces = (listMatch[1] ?? '').replaceAll('\t', '  ').length;
      const indent = Math.min(6, Math.floor(indentSpaces / 2));
      const listKind: MarkdownListKind = listMatch[2]
        ? 'check'
        : listMatch[5]
          ? 'number'
          : listMatch[4] === '-'
            ? 'dash'
            : 'bullet';
      const marker = listMatch[2] ?? listMatch[4] ?? (listMatch[5] ? `${listMatch[5]}.` : '-');
      const checked = listMatch[3] !== undefined && listMatch[3] !== ' ';
      const text = listMatch[6] ?? '';
      blocks.push({
        id: `li-${lineNo}`,
        type: 'list-item',
        listKind,
        indent,
        marker,
        checked,
        text,
        runs: readMarkdownInline(text),
        startLine: lineNo,
        endLine: lineNo,
      });
      i += 1;
      continue;
    }

    const startLine = lineNo;
    const pLines: string[] = [line];
    let endIdx = i;
    i += 1;
    while (i < lines.length && !startsSpecialBlock(lines[i] ?? '')) {
      pLines.push(lines[i] ?? '');
      endIdx = i;
      i += 1;
    }
    blocks.push({
      id: `p-${startLine}`,
      type: 'paragraph',
      text: pLines.join('\n'),
      runs: readMarkdownInline(pLines.join(' ')),
      startLine,
      endLine: endIdx + 1,
    });
  }

  return blocks;
}

/** Computes sequential numbering for ordered list items at each indent depth. */
export function markdownListNumbers(blocks: readonly MarkdownBlock[]): ReadonlyMap<string, number> {
  const numbers = new Map<string, number>();
  const counts: number[] = [];
  for (const block of blocks) {
    if (block.type !== 'list-item' || block.listKind !== 'number') {
      const nested = block.type === 'list-item' && block.indent > 0 && counts.length > 0;
      if (!nested) counts.length = 0;
      continue;
    }
    counts.length = Math.min(counts.length, block.indent + 1);
    while (counts.length < block.indent) counts.push(0);
    counts[block.indent] = (counts[block.indent] ?? 0) + 1;
    numbers.set(block.id, counts[block.indent] ?? 1);
  }
  return numbers;
}
