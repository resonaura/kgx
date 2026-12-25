/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { IndentConfig } from './types.js';

/** Leading whitespace string at the start of a line. */
export function leadingWhitespace(line: string): string {
  const match = /^[ \t]*/.exec(line);
  return match?.[0] ?? '';
}

/** Visual column width of a leading whitespace prefix, expanding tabs to tab stops. */
export function visualIndentColumns(prefix: string, tabWidth: number): number {
  let cols = 0;
  for (const ch of prefix) {
    if (ch === '\t') cols += tabWidth - (cols % tabWidth);
    else cols += 1;
  }
  return cols;
}

/** One indentation unit string according to current config. */
export const indentUnit = ({ useTabs, width }: IndentConfig): string =>
  useTabs ? '\t' : ' '.repeat(width);

/** Detects indentation style (tabs vs 2/4/8 spaces) from existing source lines. */
export function detectIndentation(
  source: string,
  fallback: IndentConfig = { useTabs: false, width: 2 },
): IndentConfig {
  const lines = source.split(/\r?\n/);
  let tabLines = 0;
  let spaceLines = 0;
  const diffs = new Map<number, number>();
  let prevSpaces = 0;
  for (const line of lines.slice(0, 400)) {
    if (line.trim() === '') continue;
    const lead = leadingWhitespace(line);
    if (lead === '') {
      prevSpaces = 0;
      continue;
    }
    if (lead.startsWith('\t')) {
      tabLines += 1;
      prevSpaces = 0;
      continue;
    }
    spaceLines += 1;
    const delta = Math.abs(lead.length - prevSpaces);
    if (delta === 2 || delta === 4 || delta === 8) {
      diffs.set(delta, (diffs.get(delta) ?? 0) + 1);
    } else if (lead.length === 2 || lead.length === 4 || lead.length === 8) {
      diffs.set(lead.length, (diffs.get(lead.length) ?? 0) + 1);
    }
    prevSpaces = lead.length;
  }
  if (tabLines === 0 && spaceLines === 0) return fallback;
  if (tabLines > spaceLines) return { useTabs: true, width: fallback.width };
  let bestWidth: 2 | 4 | 8 = fallback.width;
  let bestScore = -1;
  for (const candidate of [2, 4, 8] as const) {
    const score = diffs.get(candidate) ?? 0;
    if (score > bestScore) {
      bestScore = score;
      bestWidth = candidate;
    }
  }
  return { useTabs: false, width: bestScore > 0 ? bestWidth : fallback.width };
}

/** Removes one indentation level from the start of a line. */
export function dedentPrefix(prefix: string, config: IndentConfig): string {
  if (prefix === '') return '';
  if (prefix.endsWith('\t')) return prefix.slice(0, -1);
  let remove = 0;
  while (remove < config.width && remove < prefix.length) {
    const idx = prefix.length - 1 - remove;
    if (prefix[idx] !== ' ') break;
    remove += 1;
  }
  return remove > 0 ? prefix.slice(0, prefix.length - remove) : prefix.slice(0, -1);
}

/** Converts leading indentation across all lines to the target style. */
export function convertIndentation(
  lines: readonly string[],
  fromWidth: number,
  target: IndentConfig,
): readonly string[] {
  return lines.map((line) => {
    const lead = leadingWhitespace(line);
    if (lead === '') return line;
    const cols = visualIndentColumns(lead, fromWidth);
    const body = line.slice(lead.length);
    if (target.useTabs) {
      const tabs = Math.floor(cols / target.width);
      const rem = cols % target.width;
      return `${'\t'.repeat(tabs)}${' '.repeat(rem)}${body}`;
    }
    const levels = Math.round(cols / fromWidth);
    return `${' '.repeat(levels * target.width)}${body}`;
  });
}

const CLOSING_BY_OPEN: Readonly<Record<string, string>> = {
  '{': '}',
  '[': ']',
  '(': ')',
  '"': '"',
  "'": "'",
  '`': '`',
};
const BRACKET_PAIRS: Readonly<Record<string, string>> = {
  '{': '}',
  '[': ']',
  '(': ')',
};
const CLOSING_BRACKETS = new Set(['}', ']', ')']);

const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

/** Checks if the text before the caret opens an indented block. */
function opensBlock(beforeTrimmed: string, language?: string): boolean {
  if (beforeTrimmed === '') return false;
  const last = beforeTrimmed.at(-1) ?? '';
  if (last === '{' || last === '[' || last === '(') return true;
  if (beforeTrimmed.endsWith('=>') || beforeTrimmed.endsWith('->')) return true;
  if (last === ':') {
    const lang = language ?? '';
    if (
      lang === 'python' ||
      lang === 'yaml' ||
      lang === 'nim' ||
      lang === 'ruby' ||
      /^(case\b|default\b)/.test(beforeTrimmed)
    ) {
      return true;
    }
  }
  if (
    (language === 'ruby' || language === 'lua' || language === 'elixir' || language === 'bash') &&
    /\b(do|then|begin|else|elsif|def|fn|module|class)\s*$/.test(beforeTrimmed)
  ) {
    return true;
  }
  // Unclosed HTML/XML/JSX opening tag like `<div class="x">`
  const openTag = /<([a-zA-Z][\w:-]*)(?:\s[^<>]*)?>$/.exec(beforeTrimmed);
  if (openTag?.[1]) {
    const name = openTag[1].toLowerCase();
    if (!beforeTrimmed.endsWith('/>') && !VOID_HTML_TAGS.has(name)) {
      return !beforeTrimmed.includes(`</${openTag[1]}>`);
    }
  }
  return false;
}

export interface SmartEnterResult {
  /** Replacement text for the current line (before the break). */
  readonly beforeLine: string;
  /** Additional lines inserted after `beforeLine` (1 normally, 2 for bracket split). */
  readonly insertedLines: readonly string[];
  /** Line index offset (0-based in `insertedLines`) where the caret lands. */
  readonly caretLineOffset: number;
  /** Character offset within that line where the caret lands. */
  readonly caretColumn: number;
}

/**
 * Computes smart Enter behavior for code, markdown and plain text:
 * - preserves indentation neatly across wrapped and new lines
 * - expands `{|}`, `[|]`, `(|)` into a clean 3-line indented block
 * - increases indentation after block openers (`{`, `:`, HTML tags, `=>`, etc.)
 * - continues Markdown lists, checklists, numbered lists (auto-incrementing), and quotes
 * - continues `/* ... *\/` and `// ` comments cleanly
 */
export function computeSmartEnter(
  line: string,
  at: number,
  config: IndentConfig,
  language?: string,
  smartIndent = true,
): SmartEnterResult {
  const before = line.slice(0, at);
  const after = line.slice(at);
  if (!smartIndent) {
    return { beforeLine: before, insertedLines: [after], caretLineOffset: 0, caretColumn: 0 };
  }
  const baseIndent = leadingWhitespace(before);
  const unit = indentUnit(config);
  const trimmedBefore = before.trimEnd();
  const trimmedAfter = after.trimStart();

  // Markdown list / quote continuation (also works for plain text bullet/task lists)
  if (language === 'markdown' || language === 'plaintext' || language === undefined) {
    const mdList = /^([ \t]*)([-*+]\s+\[[ xX]\]\s+|[-*+]\s+|(\d+)([.)])\s+|>\s+)(.*)$/.exec(before);
    if (mdList) {
      const [, lead = '', marker = '', num, punct, content = ''] = mdList;
      // Pressing Enter on an empty list item clears the marker neatly
      if (content.trim() === '' && after.trim() === '') {
        return {
          beforeLine: '',
          insertedLines: [],
          caretLineOffset: -1,
          caretColumn: 0,
        };
      }
      const nextMarker = num
        ? `${Number(num) + 1}${punct ?? '.'} `
        : marker.replace(/\[[xX]\]/, '[ ]');
      const nextLine = `${lead}${nextMarker}${after}`;
      return {
        beforeLine: before,
        insertedLines: [nextLine],
        caretLineOffset: 0,
        caretColumn: lead.length + nextMarker.length,
      };
    }
  }

  // Splitting right between a matching bracket pair: `{|}`, `[|]`, `(|)`
  const openCh = trimmedBefore.at(-1);
  const closeCh = trimmedAfter.at(0);
  if (openCh && closeCh && BRACKET_PAIRS[openCh] === closeCh) {
    const innerIndent = baseIndent + unit;
    return {
      beforeLine: before,
      insertedLines: [innerIndent, `${baseIndent}${trimmedAfter}`],
      caretLineOffset: 0,
      caretColumn: innerIndent.length,
    };
  }

  // Splitting between `<div>|</div>`
  const openTag = /<([a-zA-Z][\w:-]*)(?:\s[^<>]*)?>$/.exec(trimmedBefore);
  if (openTag?.[1] && trimmedAfter.startsWith(`</${openTag[1]}>`)) {
    const innerIndent = baseIndent + unit;
    return {
      beforeLine: before,
      insertedLines: [innerIndent, `${baseIndent}${trimmedAfter}`],
      caretLineOffset: 0,
      caretColumn: innerIndent.length,
    };
  }

  // Block comment continuation (`/**`, `/*`, ` * `)
  const docComment = /^([ \t]*)\/\*\*?\s*(.*)$/.exec(before);
  if (docComment && !before.includes('*/')) {
    const [, lead = ''] = docComment;
    const prefix = `${lead} * `;
    return {
      beforeLine: before,
      insertedLines: [`${prefix}${trimmedAfter}`],
      caretLineOffset: 0,
      caretColumn: prefix.length,
    };
  }
  const midComment = /^([ \t]*)\* ?(.*)$/.exec(before);
  if (midComment && language && language !== 'markdown' && !before.includes('*/')) {
    const [, lead = '', rest = ''] = midComment;
    if (rest.trim() !== '') {
      const prefix = `${lead}* `;
      return {
        beforeLine: before,
        insertedLines: [`${prefix}${trimmedAfter}`],
        caretLineOffset: 0,
        caretColumn: prefix.length,
      };
    }
  }

  // Standard code auto-indent
  const nextIndent = opensBlock(trimmedBefore, language) ? baseIndent + unit : baseIndent;
  // Trim redundant leading whitespace from `after` when preserving indent so lines stay crisp
  const nextBody = baseIndent.length > 0 && after.startsWith(' ') ? after.trimStart() : after;
  return {
    beforeLine: before,
    insertedLines: [`${nextIndent}${nextBody}`],
    caretLineOffset: 0,
    caretColumn: nextIndent.length,
  };
}

/** Auto-closing pair lookup: returns the matching closer if typing `ch` should insert a pair. */
export function autoCloseFor(ch: string, nextChar: string): string | null {
  const close = CLOSING_BY_OPEN[ch];
  if (!close) return null;
  if (nextChar !== '' && !/[\s)\]}.,;:]/.test(nextChar)) return null;
  return close;
}

/** True when typing a closing bracket on a whitespace-only line should dedent one level. */
export function shouldAutoDedent(beforeCaret: string, ch: string): boolean {
  return CLOSING_BRACKETS.has(ch) && beforeCaret.length > 0 && /^[ \t]+$/.test(beforeCaret);
}

/** Finds matching bracket position `(lineIndex, offset)` for the bracket adjacent to the caret. */
export function findMatchingBracket(
  lines: readonly string[],
  lineIndex: number,
  at: number,
):
  | readonly [
      { readonly line: number; readonly at: number },
      { readonly line: number; readonly at: number },
    ]
  | null {
  const line = lines[lineIndex];
  if (!line) return null;
  const openToClose: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };
  const closeToOpen: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };

  let pos = -1;
  let ch = '';
  const here = line[at] ?? '';
  const prev = at > 0 ? (line[at - 1] ?? '') : '';
  if (here in openToClose || here in closeToOpen) {
    pos = at;
    ch = here;
  } else if (prev in openToClose || prev in closeToOpen) {
    pos = at - 1;
    ch = prev;
  } else {
    return null;
  }

  const forward = ch in openToClose;
  const target = forward ? openToClose[ch]! : closeToOpen[ch]!;
  let depth = 0;

  if (forward) {
    for (let li = lineIndex; li < lines.length; li += 1) {
      const text = lines[li]!;
      const start = li === lineIndex ? pos : 0;
      for (let i = start; i < text.length; i += 1) {
        if (text[i] === ch) depth += 1;
        else if (text[i] === target) {
          depth -= 1;
          if (depth === 0)
            return [
              { line: lineIndex, at: pos },
              { line: li, at: i },
            ];
        }
      }
    }
  } else {
    for (let li = lineIndex; li >= 0; li -= 1) {
      const text = lines[li]!;
      const start = li === lineIndex ? pos : text.length - 1;
      for (let i = start; i >= 0; i -= 1) {
        if (text[i] === ch) depth += 1;
        else if (text[i] === target) {
          depth -= 1;
          if (depth === 0)
            return [
              { line: li, at: i },
              { line: lineIndex, at: pos },
            ];
        }
      }
    }
  }
  return null;
}

/** Line comment token for a programming language. */
export function lineCommentFor(language?: string): readonly [string, string] {
  switch (language) {
    case 'python':
    case 'ruby':
    case 'bash':
    case 'yaml':
    case 'toml':
    case 'perl':
    case 'r':
    case 'dockerfile':
    case 'makefile':
    case 'nix':
    case 'fish':
    case 'nushell':
      return ['# ', ''];
    case 'sql':
    case 'lua':
    case 'haskell':
    case 'ada':
    case 'elm':
      return ['-- ', ''];
    case 'html':
    case 'xml':
    case 'svg':
    case 'markdown':
      return ['<!-- ', ' -->'];
    case 'css':
      return ['/* ', ' */'];
    case 'lisp':
    case 'clojure':
    case 'scheme':
    case 'ini':
      return ['; ', ''];
    default:
      return ['// ', ''];
  }
}

/** Toggles line comments on the given slice of lines while preserving minimum indentation. */
export function toggleLineComments(lines: readonly string[], language?: string): readonly string[] {
  const [open, close] = lineCommentFor(language);
  const openTrim = open.trimEnd();
  const closeTrim = close.trimStart();
  const nonEmpty = lines.filter((line) => line.trim() !== '');
  if (nonEmpty.length === 0) return lines;
  const allCommented = nonEmpty.every((line) => {
    const trimmed = line.trim();
    return trimmed.startsWith(openTrim) && (closeTrim === '' || trimmed.endsWith(closeTrim));
  });
  if (allCommented) {
    return lines.map((line) => {
      if (line.trim() === '') return line;
      const lead = leadingWhitespace(line);
      let rest = line.slice(lead.length);
      if (rest.startsWith(open)) rest = rest.slice(open.length);
      else if (rest.startsWith(openTrim)) rest = rest.slice(openTrim.length);
      if (close !== '' && rest.endsWith(close)) rest = rest.slice(0, -close.length);
      else if (closeTrim !== '' && rest.endsWith(closeTrim)) {
        rest = rest.slice(0, -closeTrim.length);
      }
      return lead + rest;
    });
  }
  const minIndent = Math.min(...nonEmpty.map((line) => leadingWhitespace(line).length));
  return lines.map((line) => {
    if (line.trim() === '') return line;
    return `${line.slice(0, minIndent)}${open}${line.slice(minIndent)}${close}`;
  });
}
