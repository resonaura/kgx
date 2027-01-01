/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { joinRuns, textOf, withMark } from './runs.js';
import {
  tableBlock,
  textBlock,
  type Block,
  type Marks,
  type Run,
  type TextBlock,
} from './types.js';

const INLINE =
  /(\*\*|__)(?=\S)(.+?)\1|(\*|_)(?=\S)(.+?)\3|~~(.+?)~~|==(.+?)==|<u>(.+?)<\/u>|\[([^\]]+)\]\((https?:[^)\s]+|mailto:[^)\s]+)\)|\\([\\`*_~=[\]#>+-])/;

/** The looks of a line of Markdown. */
export function readInline(text: string, marks: Marks = {}): readonly Run[] {
  const found = INLINE.exec(text);
  if (!found) return text === '' ? [] : [{ text, marks }];
  const [whole, , bold, , italic, strike, highlight, underline, name, link, plain] = found;
  const inner = (part: string, next: Marks): readonly Run[] => readInline(part, next);
  const middle =
    bold !== undefined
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
                : [{ text: plain ?? '', marks }];
  return joinRuns(
    [{ text: text.slice(0, found.index), marks }],
    middle,
    readInline(text.slice(found.index + whole.length), marks),
  );
}

const cellsOf = (line: string): readonly string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll('\\|', '|').replaceAll('<br>', '\n'));

const ITEM = /^(\s*)(?:([-*+])\s+\\?\[([ xX])\\?\]|([-*+])|(\d+)[.)])\s+(.*)$/;

export function readMarkdown(source: string): readonly Block[] {
  const lines = source.replaceAll('\r\n', '\n').split('\n');
  const blocks: Block[] = [];
  let code = false;
  let rows: (readonly string[])[] = [];
  const endTable = (): void => {
    if (rows.length === 0) return;
    const width = Math.max(...rows.map((row) => row.length));
    blocks.push(
      tableBlock(rows.map((row) => Array.from({ length: width }, (_, at) => row[at] ?? ''))),
    );
    rows = [];
  };
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      endTable();
      code = !code;
      continue;
    }
    if (code) {
      blocks.push(textBlock('mono', line));
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (!/^[\s|:-]+$/.test(line)) rows.push(cellsOf(line));
      continue;
    }
    endTable();
    const quote = /^\s*>\s?/.test(line);
    const text = quote ? line.replace(/^\s*>\s?/, '') : line;
    const heading = /^(#{1,6})\s+(.*)$/.exec(text);
    const item = ITEM.exec(text);
    if (heading?.[1]) {
      const kind = (['title', 'heading'] as const)[heading[1].length - 1] ?? 'subheading';
      blocks.push(textBlock(kind, readInline(heading[2] ?? ''), { quote }));
    } else if (item) {
      const kind = item[2] ? 'check' : item[5] ? 'number' : item[4] === '-' ? 'dash' : 'bullet';
      const indent = Math.min(6, Math.floor((item[1] ?? '').replaceAll('\t', '    ').length / 2));
      const checked = item[3] !== undefined && item[3] !== ' ';
      blocks.push(textBlock(kind, readInline(item[6] ?? ''), { indent, checked, quote }));
    } else blocks.push(textBlock('body', readInline(text), { quote }));
  }
  endTable();
  while (blocks.length > 1) {
    const last = blocks.at(-1);
    if (last?.type !== 'text' || last.runs.length > 0) break;
    blocks.pop();
  }
  return blocks;
}

export const readPlain = (source: string): readonly Block[] =>
  source
    .replaceAll('\r\n', '\n')
    .replace(/\n+$/, '')
    .split('\n')
    .map((line, index) => textBlock(index === 0 ? 'title' : 'body', line));

/** What a file of the note is called in a text. */
export type NameOf = (file: string) => string;

const numbered = (blocks: readonly Block[]): ReadonlyMap<string, number> => {
  const numbers = new Map<string, number>();
  const counts: number[] = [];
  for (const block of blocks) {
    if (block.type !== 'text' || block.kind !== 'number') {
      if (block.type !== 'text' || !isInner(block, counts.length)) counts.length = 0;
      continue;
    }
    counts.length = Math.min(counts.length, block.indent + 1);
    while (counts.length < block.indent) counts.push(0);
    counts[block.indent] = (counts[block.indent] ?? 0) + 1;
    numbers.set(block.id, counts[block.indent] ?? 1);
  }
  return numbers;
};
/** Another list further in does not begin the numbers around it anew. */
const isInner = (block: TextBlock, depth: number): boolean =>
  ['bullet', 'dash', 'check'].includes(block.kind) && block.indent > 0 && depth > 0;

export { numbered };

const escape = (text: string): string => text.replaceAll(/([\\`*_~[\]])/g, '\\$1');

function writeRun({ text, marks }: Run): string {
  const [, before = '', middle = '', after = ''] = /^(\s*)(.*?)(\s*)$/s.exec(text) ?? [];
  if (middle === '') return text;
  let out = escape(middle);
  if (marks.highlight) out = `==${out}==`;
  if (marks.underline) out = `<u>${out}</u>`;
  if (marks.strike) out = `~~${out}~~`;
  if (marks.italic) out = `*${out}*`;
  if (marks.bold) out = `**${out}**`;
  if (marks.link) out = `[${out}](${marks.link})`;
  return before + out + after;
}

const cell = (text: string): string => text.replaceAll('|', '\\|').replaceAll('\n', '<br>');

export function writeMarkdown(blocks: readonly Block[], nameOf: NameOf): string {
  const numbers = numbered(blocks);
  const lines: string[] = [];
  let code = false;
  for (const block of blocks) {
    const mono = block.type === 'text' && block.kind === 'mono';
    if (mono !== code) lines.push('```');
    code = mono;
    if (block.type === 'table') {
      const [head = [], ...rows] = block.rows.map((row) => `| ${row.map(cell).join(' | ')} |`);
      const width = block.rows[0]?.length ?? 1;
      lines.push(String(head), `|${' --- |'.repeat(width)}`, ...rows);
    } else if (block.type === 'file')
      lines.push(`![${nameOf(block.file)}](${encodeURI(nameOf(block.file))})`);
    else if (mono) lines.push(textOf(block.runs));
    else {
      const start = {
        title: '# ',
        heading: '## ',
        subheading: '### ',
        body: '',
        mono: '',
        bullet: '* ',
        dash: '- ',
        number: `${numbers.get(block.id) ?? 1}. `,
        check: `- [${block.checked ? 'x' : ' '}] `,
      }[block.kind];
      const text = block.runs.map(writeRun).join('');
      lines.push(`${block.quote ? '> ' : ''}${'  '.repeat(block.indent)}${start}${text}`);
    }
  }
  if (code) lines.push('```');
  return `${lines.join('\n')}\n`;
}

export function writePlain(blocks: readonly Block[], nameOf: NameOf): string {
  const numbers = numbered(blocks);
  return blocks
    .map((block) => {
      if (block.type === 'table') return block.rows.map((row) => row.join('\t')).join('\n');
      if (block.type === 'file') return `[${nameOf(block.file)}]`;
      const sign = {
        bullet: '• ',
        dash: '– ',
        number: `${numbers.get(block.id) ?? 1}. `,
        check: block.checked ? '☑ ' : '☐ ',
      };
      const start = block.kind in sign ? sign[block.kind as keyof typeof sign] : '';
      return `${'\t'.repeat(block.indent)}${start}${textOf(block.runs)}`;
    })
    .join('\n');
}
