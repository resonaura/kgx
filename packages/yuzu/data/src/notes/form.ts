/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readBlocks, type Block, type Marks, type Run } from '@kgx/desktop/data';

/** A node of a document in the form of ProseMirror, which other editors read as well. */
export interface DocumentNode {
  readonly type: string;
  readonly attrs?: Readonly<Record<string, string | number | boolean>>;
  readonly content?: readonly DocumentNode[];
  readonly text?: string;
  readonly marks?: readonly { readonly type: string; readonly attrs?: Record<string, string> }[];
}

const MARKS = { bold: 'strong', italic: 'em', underline: 'underline', strike: 'strike' } as const;
const LEVELS: Readonly<Record<string, number>> = { title: 1, heading: 2, subheading: 3 };
const LISTS = new Set(['bullet', 'dash', 'number', 'check']);

function marksOf({ highlight, link, ...on }: Marks): NonNullable<DocumentNode['marks']> {
  return [
    ...Object.entries(MARKS).flatMap(([key, type]) => (key in on ? [{ type }] : [])),
    ...(highlight === undefined ? [] : [{ type: 'highlight', attrs: { color: highlight } }]),
    ...(link === undefined ? [] : [{ type: 'link', attrs: { href: link } }]),
  ];
}

const textNode = ({ text, marks }: Run): DocumentNode => {
  const all = marksOf(marks);
  return { type: 'text', text, ...(all.length > 0 ? { marks: all } : {}) };
};
/** A text without letters is no node there. */
const inside = (content: readonly DocumentNode[]): Pick<DocumentNode, 'content'> =>
  content.length > 0 ? { content } : {};

function nodeOf(block: Block): DocumentNode {
  const { id } = block;
  if (block.type === 'file')
    return { type: 'file', attrs: { id, file: block.file, small: block.small } };
  if (block.type === 'table')
    return {
      type: 'table',
      attrs: { id },
      content: block.rows.map((row) => ({
        type: 'table_row',
        content: row.map((cell) => ({
          type: 'table_cell',
          content: [
            {
              type: 'paragraph',
              ...inside(cell === '' ? [] : [{ type: 'text', text: cell }]),
            },
          ],
        })),
      })),
    };
  const { kind, runs, indent, checked, quote, align } = block;
  const level = LEVELS[kind];
  const type =
    level !== undefined
      ? 'heading'
      : LISTS.has(kind)
        ? 'list_item'
        : kind === 'mono'
          ? 'code_block'
          : 'paragraph';
  return {
    type,
    attrs: {
      id,
      ...(level === undefined ? {} : { level }),
      ...(type === 'list_item' ? { list: kind } : {}),
      indent,
      checked,
      quote,
      align,
    },
    ...inside(runs.map(textNode)),
  };
}

export const toDocument = (blocks: readonly Block[]): DocumentNode => ({
  type: 'doc',
  content: blocks.map(nodeOf),
});

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value)) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const KIND_OF_LEVEL = ['title', 'title', 'heading', 'subheading'];

const textIn = (node: unknown): string => {
  const { text, content } = fields(node);
  return typeof text === 'string' ? text : list(content).map(textIn).join('');
};

function runOf(node: unknown): unknown {
  const { text, marks } = fields(node);
  const read: Record<string, unknown> = {};
  for (const mark of list(marks).map(fields)) {
    const attrs = fields(mark.attrs);
    if (mark.type === 'highlight') read.highlight = attrs.color;
    else if (mark.type === 'link') read.link = attrs.href;
    else for (const [key, type] of Object.entries(MARKS)) if (type === mark.type) read[key] = true;
  }
  return { text, marks: read };
}

function blockOf(node: unknown): unknown {
  const { type, attrs, content } = fields(node);
  const own = fields(attrs);
  if (type === 'file') return { ...own, type: 'file' };
  if (type === 'table')
    return {
      id: own.id,
      type: 'table',
      rows: list(content).map((row) => list(fields(row).content).map(textIn)),
    };
  const kind =
    type === 'heading'
      ? (KIND_OF_LEVEL[Number(own.level)] ?? 'subheading')
      : type === 'list_item'
        ? own.list
        : type === 'code_block'
          ? 'mono'
          : 'body';
  return { ...own, type: 'text', kind, runs: list(content).map(runOf) };
}

/** The blocks of a document. What this program does not know is left out. */
export const fromDocument = (document: unknown): readonly Block[] =>
  readBlocks(list(fields(document).content).map(blockOf));
