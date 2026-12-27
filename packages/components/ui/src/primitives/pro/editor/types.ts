/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const DOC_HIGHLIGHTS = ['gold', 'pink', 'orange', 'mint', 'blue'] as const;
export type DocHighlight = (typeof DOC_HIGHLIGHTS)[number];

export const DOC_TEXT_COLORS = [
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
export type DocTextColor = (typeof DOC_TEXT_COLORS)[number];

export const DOC_FONT_FAMILIES = ['sans', 'display', 'mono'] as const;
export type DocFontFamily = (typeof DOC_FONT_FAMILIES)[number];

export const DOC_STYLES = ['title', 'heading', 'subheading', 'h3', 'body', 'mono'] as const;
export const DOC_LISTS = ['bullet', 'dash', 'number', 'check'] as const;
export type DocBlockKind = (typeof DOC_STYLES)[number] | (typeof DOC_LISTS)[number];
export type DocAlignment = 'left' | 'center' | 'right';
export type DocLineSpacing = 1 | 1.15 | 1.4 | 1.6 | 2;
export type MarkdownEditorMode = 'edit' | 'split' | 'preview';

export const ALERT_KINDS = ['note', 'tip', 'important', 'warning', 'caution'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
export type ColumnAlign = 'left' | 'center' | 'right';
export type MarkdownListKind = 'bullet' | 'dash' | 'number' | 'check';

export interface DocMarks {
  readonly bold?: true;
  readonly italic?: true;
  readonly underline?: true;
  readonly strike?: true;
  readonly code?: true;
  readonly color?: DocTextColor;
  readonly customColor?: string;
  readonly highlight?: DocHighlight;
  readonly font?: DocFontFamily;
  readonly size?: number;
  readonly link?: string;
}

export interface DocRun {
  readonly text: string;
  readonly marks: DocMarks;
}

interface SourceSpan {
  readonly id: string;
  /** 1-based inclusive starting line in the canonical Markdown source. */
  readonly startLine: number;
  /** 1-based inclusive ending line in the canonical Markdown source. */
  readonly endLine: number;
}

export interface MdHeadingBlock extends SourceSpan {
  readonly type: 'heading';
  readonly level: 1 | 2 | 3 | 4 | 5 | 6;
  readonly text: string;
  readonly runs: readonly DocRun[];
}

export interface MdParagraphBlock extends SourceSpan {
  readonly type: 'paragraph';
  readonly text: string;
  readonly runs: readonly DocRun[];
}

export interface MdListItemBlock extends SourceSpan {
  readonly type: 'list-item';
  readonly listKind: MarkdownListKind;
  readonly indent: number;
  readonly marker: string;
  readonly checked: boolean;
  readonly text: string;
  readonly runs: readonly DocRun[];
}

export interface MdBlockquoteBlock extends SourceSpan {
  readonly type: 'blockquote';
  readonly lines: readonly string[];
  readonly runs: readonly DocRun[];
}

export interface MdAlertBlock extends SourceSpan {
  readonly type: 'alert';
  readonly kind: AlertKind;
  readonly lines: readonly string[];
  readonly runs: readonly DocRun[];
}

export interface MdCodeBlock extends SourceSpan {
  readonly type: 'code';
  readonly language?: string;
  readonly fence: string;
  readonly code: string;
}

export interface MdTableBlock extends SourceSpan {
  readonly type: 'table';
  readonly rows: readonly (readonly string[])[];
  readonly alignments: readonly ColumnAlign[];
}

export interface MdImageBlock extends SourceSpan {
  readonly type: 'image';
  readonly alt: string;
  readonly url: string;
  readonly title?: string;
}

export interface MdFootnoteBlock extends SourceSpan {
  readonly type: 'footnote';
  readonly label: string;
  readonly text: string;
  readonly runs: readonly DocRun[];
}

export interface MdRuleBlock extends SourceSpan {
  readonly type: 'rule';
  readonly raw: string;
}

export type MarkdownBlock =
  | MdHeadingBlock
  | MdParagraphBlock
  | MdListItemBlock
  | MdBlockquoteBlock
  | MdAlertBlock
  | MdCodeBlock
  | MdTableBlock
  | MdImageBlock
  | MdFootnoteBlock
  | MdRuleBlock;

const EMOJI_MAP: Readonly<Record<string, string>> = {
  rocket: '🚀',
  sparkles: '✨',
  fire: '🔥',
  tada: '🎉',
  bulb: '💡',
  memo: '📝',
  bug: '🐛',
  wrench: '🔧',
  zap: '⚡',
  warning: '⚠️',
  info: 'ℹ️',
  check: '✅',
  white_check_mark: '✅',
  x: '❌',
  star: '⭐',
  heart: '❤️',
  thumbsup: '👍',
  '+1': '👍',
  thumbsdown: '👎',
  '-1': '👎',
  eyes: '👀',
  lock: '🔒',
  key: '🔑',
  book: '📖',
  package: '📦',
  art: '🎨',
  pushpin: '📌',
  link: '🔗',
  mag: '🔍',
  hourglass: '⏳',
  stopwatch: '⏱️',
  checkered_flag: '🏁',
  shield: '🛡️',
  gear: '⚙️',
  folder: '📁',
  page_facing_up: '📄',
  chart_with_upwards_trend: '📈',
  hammer: '🔨',
  construction: '🚧',
  recycle: '♻️',
  clap: '👏',
  wave: '👋',
  thinking: '🤔',
  smile: '😄',
};

const SHORTCODE = /:([a-z0-9_+-]+):/gi;

/** Replaces common GitHub `:emoji:` shortcodes outside inline backtick code spans. */
export function expandEmojiShortcodes(text: string): string {
  if (!text.includes(':')) return text;
  const parts = text.split(/(`[^`\n]*`)/g);
  return parts
    .map((part, index) => {
      if (index % 2 === 1) return part;
      return part.replace(
        SHORTCODE,
        (whole, name: string) => EMOJI_MAP[name.toLowerCase()] ?? whole,
      );
    })
    .join('');
}
