/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { joinRuns, textOf, withMark } from '../model/runs.js';
import {
  ruleBlock,
  tableBlock,
  textBlock,
  type Block,
  type Marks,
  type Run,
  type TextBlock,
} from '../model/types.js';

const INLINE =
  /`([^`\n]+)`|(\*\*|__)(?=\S)(.+?)\2|(\*|_)(?=\S)(.+?)\4|~~(.+?)~~|==(.+?)==|<u>(.+?)<\/u>|\[([^\]]+)\]\((https?:[^)\s]+|mailto:[^)\s]+)\)|\\([\\`*_~=[\]#>+-])/;

export function readInlineMarkdown(text: string, marks: Marks = {}): readonly Run[] {
  const found = INLINE.exec(text);
  if (!found) return text === '' ? [] : [{ text, marks }];
  const [whole, code, , bold, , italic, strike, highlight, underline, name, link, escaped] = found;
  const inner = (part: string, next: Marks): readonly Run[] => readInlineMarkdown(part, next);
  const middle =
    code !== undefined
      ? [{ text: code, marks: withMark(marks, 'code', true) }]
      : bold !== undefined
        ? inner(bold, withMark(marks, 'bold', true))
        : italic !== undefined
          ? inner(italic, withMark(marks, 'italic', true))
          : strike !== undefined
            ? inner(strike, withMark(marks, 'strike', true))
            : highlight !== undefined
              ? inner(highlight, withMark(marks, 'highlight', 'gold'))
              : underline !== undefined
                ? inner(underline, withMark(marks, 'underline', true))
                : name !== undefined && link !== undefined
                  ? inner(name, withMark(marks, 'link', link))
                  : [{ text: escaped ?? '', marks }];
  return joinRuns(
    [{ text: text.slice(0, found.index), marks }],
    middle,
    readInlineMarkdown(text.slice(found.index + whole.length), marks),
  );
}

const cellsOf = (line: string): readonly string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|').replaceAll('<br>', '\n'));

const LIST_ITEM = /^(\s*)(?:([-*+])\s+\[([ xX])\]|([-*+])|(\d+)[.)])\s+(.*)$/;

/** Parses Markdown text into rich Editor blocks (headings, lists, checklists, tables, rules, code). */
export function readMarkdownBlocks(source: string): readonly Block[] {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const blocks: Block[] = [];
  let inFence = false;
  let tableRows: (readonly string[])[] = [];

  const flushTable = (): void => {
    if (tableRows.length === 0) return;
    const width = Math.max(1, ...tableRows.map((row) => row.length));
    blocks.push(
      tableBlock(
        tableRows.map((row) => Array.from({ length: width }, (_, at) => row[at] ?? '')),
        true,
      ),
    );
    tableRows = [];
  };

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      flushTable();
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      blocks.push(textBlock('mono', line));
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (!/^[\s|:-]+$/.test(line)) tableRows.push(cellsOf(line));
      continue;
    }
    flushTable();
    if (/^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line)) {
      blocks.push(ruleBlock());
      continue;
    }
    const quote = /^\s*>\s?/.test(line);
    const text = quote ? line.replace(/^\s*>\s?/, '') : line;
    const heading = /^(#{1,6})\s+(.*)$/.exec(text);
    const item = LIST_ITEM.exec(text);
    if (heading?.[1]) {
      const level = heading[1].length;
      const kind =
        level === 1 ? 'title' : level === 2 ? 'heading' : level === 3 ? 'subheading' : 'h3';
      blocks.push(textBlock(kind, readInlineMarkdown(heading[2] ?? ''), { quote }));
    } else if (item) {
      const kind = item[2] ? 'check' : item[5] ? 'number' : item[4] === '-' ? 'dash' : 'bullet';
      const indent = Math.min(8, Math.floor((item[1] ?? '').replaceAll('\t', '  ').length / 2));
      const checked = item[3] !== undefined && item[3] !== ' ';
      blocks.push(textBlock(kind, readInlineMarkdown(item[6] ?? ''), { indent, checked, quote }));
    } else {
      blocks.push(textBlock('body', readInlineMarkdown(text), { quote }));
    }
  }
  flushTable();
  while (blocks.length > 1) {
    const last = blocks.at(-1);
    if (last?.type !== 'text' || last.runs.length > 0) break;
    blocks.pop();
  }
  return blocks.length > 0 ? blocks : [textBlock('body')];
}

export function numberedMap(blocks: readonly Block[]): ReadonlyMap<string, number> {
  const numbers = new Map<string, number>();
  const counts: number[] = [];
  for (const block of blocks) {
    if (block.type !== 'text' || block.kind !== 'number') {
      const inner =
        block.type === 'text' &&
        ['bullet', 'dash', 'check'].includes(block.kind) &&
        block.indent > 0 &&
        counts.length > 0;
      if (!inner) counts.length = 0;
      continue;
    }
    counts.length = Math.min(counts.length, block.indent + 1);
    while (counts.length < block.indent) counts.push(0);
    counts[block.indent] = (counts[block.indent] ?? 0) + 1;
    numbers.set(block.id, counts[block.indent] ?? 1);
  }
  return numbers;
}

const escapeMd = (text: string): string => text.replaceAll(/([\\`*_~[\]])/g, '\\$1');

function writeRunMd({ text, marks }: Run): string {
  const [, before = '', middle = '', after = ''] = /^(\s*)(.*?)(\s*)$/s.exec(text) ?? [];
  if (middle === '') return text;
  if (marks.code) return `${before}\`${middle}\`${after}`;
  let out = escapeMd(middle);
  if (marks.highlight) out = `==${out}==`;
  if (marks.underline) out = `<u>${out}</u>`;
  if (marks.strike) out = `~~${out}~~`;
  if (marks.italic) out = `*${out}*`;
  if (marks.bold) out = `**${out}**`;
  if (marks.link) out = `[${out}](${marks.link})`;
  return before + out + after;
}

const mdCell = (text: string): string => text.replaceAll('|', '\\|').replaceAll('\n', '<br>');

/** Serializes rich Editor blocks into clean GFM Markdown. */
export function writeMarkdownBlocks(blocks: readonly Block[]): string {
  const numbers = numberedMap(blocks);
  const lines: string[] = [];
  let inCode = false;
  for (const block of blocks) {
    const mono = block.type === 'text' && block.kind === 'mono';
    if (mono !== inCode) lines.push('```');
    inCode = mono;
    if (block.type === 'rule') {
      lines.push('---');
    } else if (block.type === 'table') {
      const [head = '', ...rest] = block.rows.map((row) => `| ${row.map(mdCell).join(' | ')} |`);
      const width = Math.max(1, block.rows[0]?.length ?? 1);
      lines.push(head, `|${' --- |'.repeat(width)}`, ...rest);
    } else if (mono) {
      lines.push(textOf(block.runs));
    } else {
      const prefix: Readonly<Record<TextBlock['kind'], string>> = {
        title: '# ',
        heading: '## ',
        subheading: '### ',
        h3: '#### ',
        body: '',
        mono: '',
        bullet: '* ',
        dash: '- ',
        number: `${numbers.get(block.id) ?? 1}. `,
        check: `- [${block.checked ? 'x' : ' '}] `,
      };
      const text = block.runs.map(writeRunMd).join('');
      lines.push(
        `${block.quote ? '> ' : ''}${'  '.repeat(block.indent)}${prefix[block.kind]}${text}`,
      );
    }
  }
  if (inCode) lines.push('```');
  return `${lines.join('\n')}\n`;
}

/** Converts rich blocks into clean plain text. */
export function writePlainBlocks(blocks: readonly Block[]): string {
  const numbers = numberedMap(blocks);
  return blocks
    .map((block) => {
      if (block.type === 'rule') return '────────────────────────────────';
      if (block.type === 'table') return block.rows.map((row) => row.join('\t')).join('\n');
      const prefix =
        block.kind === 'bullet'
          ? '• '
          : block.kind === 'dash'
            ? '– '
            : block.kind === 'number'
              ? `${numbers.get(block.id) ?? 1}. `
              : block.kind === 'check'
                ? block.checked
                  ? '☑ '
                  : '☐ '
                : '';
      return `${'  '.repeat(block.indent)}${prefix}${textOf(block.runs)}`;
    })
    .join('\n');
}
