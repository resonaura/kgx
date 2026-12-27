/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const HIGHLIGHTS = ['gold', 'pink', 'orange', 'mint', 'blue'] as const;
export type Highlight = (typeof HIGHLIGHTS)[number];

export const TEXT_COLORS = [
  'default',
  'muted',
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'violet',
  'pink',
] as const;
export type TextColor = (typeof TEXT_COLORS)[number];

export const FONT_FAMILIES = ['sans', 'display', 'mono'] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

export const TOGGLES = ['bold', 'italic', 'underline', 'strike', 'code'] as const;
export type Toggle = (typeof TOGGLES)[number];

export const STYLES = ['title', 'heading', 'subheading', 'h3', 'body', 'mono'] as const;
export const LISTS = ['bullet', 'dash', 'number', 'check'] as const;
export const KINDS = [...STYLES, ...LISTS] as const;
export type BlockKind = (typeof KINDS)[number];

export const ALIGNMENTS = ['left', 'center', 'right'] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

export const SPACINGS = [1, 1.15, 1.4, 1.6, 2] as const;
export type LineSpacing = (typeof SPACINGS)[number];

export const FONT_SIZES = [10, 11, 12, 13, 14, 15, 16, 18, 20, 24, 28, 36, 48] as const;

export type DocumentMode = 'rich' | 'code' | 'plain';
export type DocumentFormat = 'txt' | 'md' | 'rtf' | 'docx' | 'doc' | 'odt' | 'html' | 'code';
export type ExportFormat = 'rtf' | 'docx' | 'odt' | 'html' | 'md' | 'txt';
export type LineEnding = 'lf' | 'crlf';
export type MarkdownView = 'edit' | 'split' | 'preview';

/** Inline character formatting for rich documents. Unset fields inherit paragraph defaults. */
export interface Marks {
  readonly bold?: true;
  readonly italic?: true;
  readonly underline?: true;
  readonly strike?: true;
  readonly code?: true;
  readonly color?: TextColor;
  /** Exact hex color (#rrggbb) imported from RTF, DOCX, ODT or HTML. */
  readonly customColor?: string;
  readonly highlight?: Highlight;
  readonly font?: FontFamily;
  readonly size?: number;
  readonly link?: string;
}

/** A contiguous run of text sharing identical character marks. */
export interface Run {
  readonly text: string;
  readonly marks: Marks;
}

export interface TextBlock {
  readonly id: string;
  readonly type: 'text';
  readonly kind: BlockKind;
  readonly runs: readonly Run[];
  readonly indent: number;
  readonly checked: boolean;
  readonly quote: boolean;
  readonly align: Alignment;
  readonly spacing?: LineSpacing;
}

export interface TableBlock {
  readonly id: string;
  readonly type: 'table';
  readonly rows: readonly (readonly string[])[];
  readonly headerRow?: boolean;
}

export interface RuleBlock {
  readonly id: string;
  readonly type: 'rule';
}

export type Block = TextBlock | TableBlock | RuleBlock;

/** Caret or selection endpoint. Non-text blocks have two positions: 0 before, 1 after. */
export interface Spot {
  readonly block: string;
  readonly at: number;
}

export interface Choice {
  readonly anchor: Spot;
  readonly head: Spot;
}

export interface Draft {
  readonly blocks: readonly Block[];
  readonly choice: Choice;
  /** Pending inline formatting applied to the next typed character. */
  readonly next?: Marks;
}

export interface IndentConfig {
  readonly useTabs: boolean;
  readonly width: 2 | 4 | 8;
}

export interface EditorPreferences {
  readonly defaultMode: 'rich' | 'plain';
  readonly fontFamily: FontFamily;
  readonly fontSize: number;
  readonly codeFontSize: number;
  readonly lineSpacing: LineSpacing;
  readonly indent: IndentConfig;
  readonly autoDetectLanguage: boolean;
  readonly autoClosePairs: boolean;
  readonly smartIndent: boolean;
  readonly wordWrap: boolean;
  readonly hangingIndentWrap: boolean;
  readonly lineNumbers: boolean;
  readonly indentGuides: boolean;
  readonly showInvisibles: boolean;
  readonly highlightActiveLine: boolean;
  readonly showFormatBar: boolean;
  readonly showRuler: boolean;
  readonly showStatusBar: boolean;
  readonly showSidebar: boolean;
  readonly wrapToPage: boolean;
  readonly lightPaper: boolean;
  readonly syncScroll: boolean;
  readonly autoSave: boolean;
  readonly markdownView: MarkdownView;
}

export const DEFAULT_PREFERENCES: EditorPreferences = {
  defaultMode: 'rich',
  fontFamily: 'sans',
  fontSize: 14,
  codeFontSize: 13,
  lineSpacing: 1.4,
  indent: { useTabs: false, width: 2 },
  autoDetectLanguage: true,
  autoClosePairs: true,
  smartIndent: true,
  wordWrap: true,
  hangingIndentWrap: true,
  lineNumbers: true,
  indentGuides: true,
  showInvisibles: false,
  highlightActiveLine: true,
  showFormatBar: true,
  showRuler: false,
  showStatusBar: true,
  showSidebar: false,
  wrapToPage: false,
  lightPaper: false,
  syncScroll: true,
  autoSave: false,
  markdownView: 'split',
};

export const isList = (kind: BlockKind): boolean => LISTS.some((list) => list === kind);

let counter = 0;

/** Generates a unique identifier for blocks and tabs within and across sessions. */
export function newId(): string {
  counter += 1;
  return `ed-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const textBlock = (
  kind: BlockKind = 'body',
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

export const tableBlock = (rows: TableBlock['rows'], headerRow = true): TableBlock => ({
  id: newId(),
  type: 'table',
  rows,
  headerRow,
});

export const ruleBlock = (): RuleBlock => ({
  id: newId(),
  type: 'rule',
});

/** Converts plain multiline source text into code/plain line blocks. */
export function sourceToBlocks(source: string): readonly TextBlock[] {
  const normalized = source.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
  return normalized.split('\n').map((line) => textBlock('mono', line));
}

/** Joins blocks into raw newline-separated source text for code/plain mode. */
export function blocksToSource(blocks: readonly Block[], eol: LineEnding = 'lf'): string {
  const sep = eol === 'crlf' ? '\r\n' : '\n';
  return blocks
    .map((block) => {
      if (block.type === 'text') return block.runs.map((run) => run.text).join('');
      if (block.type === 'table') return block.rows.map((row) => row.join('\t')).join(sep);
      return '---';
    })
    .join(sep);
}
