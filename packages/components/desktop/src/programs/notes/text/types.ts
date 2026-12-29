/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const HIGHLIGHTS = ['gold', 'pink', 'orange', 'mint', 'blue'] as const;
export type Highlight = (typeof HIGHLIGHTS)[number];

export const TOGGLES = ['bold', 'italic', 'underline', 'strike'] as const;
export type Toggle = (typeof TOGGLES)[number];

export const FACES = ['serif', 'mono', 'rounded'] as const;
/** The kind of a font, so that it is there on any computer. */
export type Face = (typeof FACES)[number];
export const INKS = [
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'violet',
  'rose',
  'gray',
] as const;
export type Ink = (typeof INKS)[number];

/** How letters look. What is not said is off. */
export interface Marks {
  readonly bold?: true;
  readonly italic?: true;
  readonly underline?: true;
  readonly strike?: true;
  readonly highlight?: Highlight;
  readonly link?: string;
  // What letters to others have, and notes do not offer.
  readonly face?: Face;
  /** Beside the size of the line: 1.5 is half as large again. */
  readonly scale?: number;
  readonly ink?: Ink;
}

/** Letters of one look. */
export interface Run {
  readonly text: string;
  readonly marks: Marks;
}

export const STYLES = ['title', 'heading', 'subheading', 'body', 'mono'] as const;
export const LISTS = ['bullet', 'dash', 'number', 'check'] as const;
export const KINDS = [...STYLES, ...LISTS] as const;
export type Kind = (typeof KINDS)[number];
export const ALIGNMENTS = ['left', 'center', 'right'] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

export interface TextBlock {
  readonly id: string;
  readonly type: 'text';
  readonly kind: Kind;
  readonly runs: readonly Run[];
  readonly indent: number;
  readonly checked: boolean;
  readonly quote: boolean;
  readonly align: Alignment;
}

export interface TableBlock {
  readonly id: string;
  readonly type: 'table';
  readonly rows: readonly (readonly string[])[];
}

/** A picture or another file that the library keeps. */
export interface FileBlock {
  readonly id: string;
  readonly type: 'file';
  readonly file: string;
  readonly small: boolean;
}

export type Block = TextBlock | TableBlock | FileBlock;

/** A place between letters. A table or a file has two: 0 before it and 1 after it. */
export interface Spot {
  readonly block: string;
  readonly at: number;
}

/** What is chosen goes from where the choice began to where it ends now, in any direction. */
export interface Choice {
  readonly anchor: Spot;
  readonly head: Spot;
}

export interface Draft {
  readonly blocks: readonly Block[];
  readonly choice: Choice;
  /** The look of the next letters, where it is not that of the letter before them. */
  readonly next?: Marks;
}

export const isList = (kind: Kind): boolean => LISTS.some((list) => list === kind);

let last = 0;
/** An id that no other block, note or folder has, in this session or an earlier one. */
export function newId(): string {
  last += 1;
  return `${Date.now().toString(36)}-${last.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const textBlock = (
  kind: Kind,
  runs: readonly Run[] | string = [],
  more: Partial<Omit<TextBlock, 'type' | 'kind' | 'runs'>> = {},
): TextBlock => ({
  id: newId(),
  type: 'text',
  kind,
  runs: typeof runs === 'string' ? (runs === '' ? [] : [{ text: runs, marks: {} }]) : runs,
  indent: 0,
  checked: false,
  quote: false,
  align: 'left',
  ...more,
});

export const tableBlock = (rows: TableBlock['rows']): TableBlock => ({
  id: newId(),
  type: 'table',
  rows,
});
