/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { joinRuns, textOf } from '../model/runs.js';
import {
  tableBlock,
  textBlock,
  type Alignment,
  type Block,
  type FontFamily,
  type Highlight,
  type LineSpacing,
  type Marks,
  type Run,
} from '../model/types.js';
import { nearestHighlight, writeRtf } from './rtf-write.js';

export { writeRtf };

// Windows-1251 (Cyrillic) high bytes 0x80..0xFF
const CP1251_HIGH =
  'ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—\u0098™љ›њќћџ\u00a0ЎўЈ¤Ґ¦§Ё©Є«¬\u00ad®Ї°±Ііґµ¶·ё№є»јЅѕї' +
  'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя';

// Windows-1252 high bytes 0x80..0x9F
const CP1252_80_9F = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

function decodeByte(byte: number, codepage: number): string {
  if (byte < 0x80) return String.fromCharCode(byte);
  if (codepage === 1251) return CP1251_HIGH[byte - 0x80] ?? '?';
  if (byte <= 0x9f) return CP1252_80_9F[byte - 0x80] ?? String.fromCharCode(byte);
  return String.fromCharCode(byte);
}

const SKIP_DESTINATIONS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'object',
  'header',
  'footer',
  'headerl',
  'headerr',
  'headerf',
  'footerl',
  'footerr',
  'footerf',
  'listtable',
  'listoverridetable',
  'revtbl',
  'rsidtbl',
  'xmlnstbl',
  'datastore',
  'themedata',
  'colorschememapping',
  'latentstyles',
  'mmathPr',
  'pgdsctbl',
  'fldinst',
  'nonshppict',
  'shppict',
  'footnote',
  'generator',
  'expandedcolortbl',
  'cocoartf',
]);

function rgbToHex(r: number, g: number, b: number): string {
  const hex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function fontFamilyFromName(name: string, hint?: string): FontFamily {
  const lower = name.toLowerCase();
  if (
    hint === 'fmodern' ||
    /mono|courier|menlo|monaco|consolas|fira code|jetbrains|sf mono|dejavu sans mono/.test(lower)
  ) {
    return 'mono';
  }
  if (
    hint === 'froman' ||
    /georgia|times|palatino|garamond|baskerville|new york|serif/.test(lower)
  ) {
    return 'display';
  }
  return 'sans';
}

function parseColorTable(raw: string): readonly (string | null)[] {
  return raw.split(';').map((entry) => {
    const r = /\\red(\d+)/.exec(entry);
    const g = /\\green(\d+)/.exec(entry);
    const b = /\\blue(\d+)/.exec(entry);
    return r?.[1] && g?.[1] && b?.[1] ? rgbToHex(Number(r[1]), Number(g[1]), Number(b[1])) : null;
  });
}

function parseFontTable(raw: string): Map<number, FontFamily> {
  const map = new Map<number, FontFamily>();
  const entryRe = /\\f(\d+)([^;{}]*);/g;
  let match = entryRe.exec(raw);
  while (match) {
    const id = Number(match[1]);
    const body = match[2] ?? '';
    const hint = /\\(fmodern|froman|fswiss|fnil)/.exec(body)?.[1];
    const name = body.replace(/\\[a-zA-Z]+-?\d*\s?/g, '').trim();
    map.set(id, fontFamilyFromName(name, hint));
    match = entryRe.exec(raw);
  }
  return map;
}

function extractBalancedGroup(source: string, openPos: number): string {
  let depth = 0;
  for (let i = openPos; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(openPos + 1, i);
    }
  }
  return source.slice(openPos + 1);
}

interface RtfState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  size: number | undefined;
  font: FontFamily | undefined;
  color: string | undefined;
  highlight: Highlight | undefined;
  link: string | undefined;
  uc: number;
  skip: boolean;
  inFieldInst: boolean;
}

interface ParaState {
  align: Alignment;
  indent: number;
  spacing: LineSpacing | undefined;
  inTable: boolean;
}

function stateToMarks(s: RtfState): Marks {
  const marks: Record<string, unknown> = {};
  if (s.bold) marks.bold = true;
  if (s.italic) marks.italic = true;
  if (s.underline) marks.underline = true;
  if (s.strike) marks.strike = true;
  if (s.size !== undefined && s.size !== 12 && s.size !== 14) marks.size = s.size;
  if (s.font && s.font !== 'sans') marks.font = s.font;
  if (s.color) marks.customColor = s.color;
  if (s.highlight) marks.highlight = s.highlight;
  if (s.link) marks.link = s.link;
  return marks as Marks;
}

/** Parses an RTF 1.9 document into rich Editor blocks (Unicode, CP1251/1252, tables, links). */
export function readRtf(source: string): readonly Block[] {
  const cpgMatch = /\\ansicpg(\d+)/.exec(source);
  const codepage = cpgMatch?.[1] ? Number(cpgMatch[1]) : 1252;

  const fontTblIdx = source.indexOf('{\\fonttbl');
  const fontTable =
    fontTblIdx >= 0
      ? parseFontTable(extractBalancedGroup(source, fontTblIdx))
      : new Map<number, FontFamily>();

  const colorTblIdx = source.indexOf('{\\colortbl');
  const colorTable =
    colorTblIdx >= 0 ? parseColorTable(extractBalancedGroup(source, colorTblIdx)) : [];

  const blocks: Block[] = [];
  let currentRuns: Run[] = [];
  let para: ParaState = { align: 'left', indent: 0, spacing: undefined, inTable: false };
  let tableRows: string[][] = [];
  let currentRow: string[] = [];
  let pendingLink: string | undefined;
  let fieldBuffer = '';
  let skipChars = 0;

  const flushTable = (): void => {
    if (tableRows.length === 0) return;
    const cols = Math.max(1, ...tableRows.map((row) => row.length));
    const normalized = tableRows.map((row) =>
      Array.from({ length: cols }, (_, idx) => row[idx] ?? ''),
    );
    blocks.push(tableBlock(normalized, normalized.length > 1));
    tableRows = [];
    currentRow = [];
  };

  const flushParagraph = (): void => {
    flushTable();
    const runs = joinRuns(currentRuns);
    const fullText = textOf(runs);
    let kind: 'title' | 'heading' | 'subheading' | 'body' | 'bullet' | 'mono' = 'body';
    if (runs.length > 0 && runs.every((r) => r.marks.font === 'mono')) {
      kind = 'mono';
    } else if (fullText.startsWith('• ')) {
      kind = 'bullet';
    } else if (runs.length > 0 && runs.every((r) => r.marks.bold)) {
      const sz = runs[0]?.marks.size ?? 14;
      if (sz >= 22) kind = 'title';
      else if (sz >= 17) kind = 'heading';
      else if (sz >= 15) kind = 'subheading';
    }
    const cleanedRuns =
      kind === 'bullet' && runs[0]
        ? joinRuns([{ ...runs[0], text: runs[0].text.replace(/^• /, '') }, ...runs.slice(1)])
        : runs;
    blocks.push(
      textBlock(kind, cleanedRuns, {
        align: para.align,
        indent: para.indent,
        ...(para.spacing ? { spacing: para.spacing } : {}),
      }),
    );
    currentRuns = [];
  };

  const pushText = (text: string, state: RtfState): void => {
    if (state.inFieldInst) {
      fieldBuffer += text;
      return;
    }
    if (state.skip || text === '') return;
    currentRuns.push({ text, marks: stateToMarks(state) });
  };

  const initial: RtfState = {
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    size: undefined,
    font: undefined,
    color: undefined,
    highlight: undefined,
    link: undefined,
    uc: 1,
    skip: false,
    inFieldInst: false,
  };
  const stack: RtfState[] = [{ ...initial }];

  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i]!;
    const state = stack.at(-1) ?? initial;

    if (ch === '{') {
      const nextState: RtfState = { ...state };
      if (pendingLink && !state.skip && !state.inFieldInst) nextState.link = pendingLink;
      stack.push(nextState);
      i += 1;
      continue;
    }
    if (ch === '}') {
      const popped = stack.pop();
      if (popped?.inFieldInst) {
        const href = /HYPERLINK\s+"([^"]+)"/i.exec(fieldBuffer)?.[1];
        if (href && /^https?:|^mailto:/i.test(href)) pendingLink = href;
        fieldBuffer = '';
      } else if (popped?.link && popped.link === pendingLink) {
        pendingLink = undefined;
      }
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }

    if (ch === '\\') {
      i += 1;
      if (i >= len) break;
      const next = source[i]!;
      if (next === '\\' || next === '{' || next === '}') {
        if (skipChars > 0) skipChars -= 1;
        else pushText(next, state);
        i += 1;
        continue;
      }
      if (next === '~') {
        pushText('\u00a0', state);
        i += 1;
        continue;
      }
      if (next === '_' || next === '-') {
        if (next === '_') pushText('-', state);
        i += 1;
        continue;
      }
      if (next === '\n' || next === '\r') {
        if (!state.skip) flushParagraph();
        i += 1;
        continue;
      }
      if (next === '*') {
        if (!source.slice(i + 1, i + 12).startsWith('\\fldinst')) state.skip = true;
        i += 1;
        continue;
      }
      if (next === "'") {
        const byte = Number.parseInt(source.slice(i + 1, i + 3), 16);
        i += 3;
        if (!Number.isNaN(byte)) {
          if (skipChars > 0) skipChars -= 1;
          else pushText(decodeByte(byte, codepage), state);
        }
        continue;
      }

      const wordStart = i;
      while (i < len && /[a-zA-Z]/.test(source[i]!)) i += 1;
      const word = source.slice(wordStart, i);
      let param: number | undefined;
      if (i < len && (source[i] === '-' || /[0-9]/.test(source[i]!))) {
        const numStart = i;
        if (source[i] === '-') i += 1;
        while (i < len && /[0-9]/.test(source[i]!)) i += 1;
        param = Number.parseInt(source.slice(numStart, i), 10);
      }
      if (i < len && source[i] === ' ') i += 1;

      if (word === 'fldinst') {
        state.inFieldInst = true;
        state.skip = false;
        fieldBuffer = '';
        continue;
      }
      if (word === 'fldrslt') {
        state.inFieldInst = false;
        state.skip = false;
        if (pendingLink) state.link = pendingLink;
        continue;
      }
      if (SKIP_DESTINATIONS.has(word)) {
        state.skip = true;
        continue;
      }
      if (state.skip && !state.inFieldInst) continue;

      switch (word) {
        case 'b':
          state.bold = param !== 0;
          break;
        case 'i':
          state.italic = param !== 0;
          break;
        case 'ul':
          state.underline = param !== 0;
          break;
        case 'ulnone':
          state.underline = false;
          break;
        case 'strike':
        case 'striked':
          state.strike = param !== 0;
          break;
        case 'plain':
          state.bold = false;
          state.italic = false;
          state.underline = false;
          state.strike = false;
          state.color = undefined;
          state.highlight = undefined;
          state.size = undefined;
          break;
        case 'fs':
          if (param !== undefined && param > 0) state.size = Math.round(param / 2);
          break;
        case 'f':
          if (param !== undefined) state.font = fontTable.get(param);
          break;
        case 'cf':
          state.color =
            param !== undefined && param > 0 ? (colorTable[param] ?? undefined) : undefined;
          break;
        case 'highlight':
        case 'cb': {
          const hex = param !== undefined && param > 0 ? colorTable[param] : null;
          state.highlight = hex ? nearestHighlight(hex) : undefined;
          break;
        }
        case 'uc':
          if (param !== undefined && param >= 0) state.uc = param;
          break;
        case 'u':
          if (param !== undefined) {
            const code = param < 0 ? param + 65_536 : param;
            pushText(String.fromCharCode(code), state);
            skipChars = state.uc;
          }
          break;
        case 'pard':
          para = { align: 'left', indent: 0, spacing: undefined, inTable: false };
          break;
        case 'ql':
        case 'qj':
          para.align = 'left';
          break;
        case 'qc':
          para.align = 'center';
          break;
        case 'qr':
          para.align = 'right';
          break;
        case 'li':
          if (param !== undefined) para.indent = Math.max(0, Math.min(8, Math.round(param / 360)));
          break;
        case 'sl':
          if (param !== undefined && param > 0) {
            const ratio = param / 240;
            para.spacing =
              ratio >= 1.8 ? 2 : ratio >= 1.5 ? 1.6 : ratio >= 1.25 ? 1.4 : ratio >= 1.1 ? 1.15 : 1;
          }
          break;
        case 'intbl':
          para.inTable = true;
          break;
        case 'cell':
          currentRow.push(textOf(joinRuns(currentRuns)).trim());
          currentRuns = [];
          break;
        case 'row':
          if (currentRow.length > 0) tableRows.push(currentRow);
          currentRow = [];
          break;
        case 'par':
          if (para.inTable) pushText('\n', state);
          else flushParagraph();
          break;
        case 'line':
          pushText('\n', state);
          break;
        case 'tab':
          pushText('\t', state);
          break;
        case 'emdash':
          pushText('—', state);
          break;
        case 'endash':
          pushText('–', state);
          break;
        case 'lquote':
          pushText('‘', state);
          break;
        case 'rquote':
          pushText('’', state);
          break;
        case 'ldblquote':
          pushText('“', state);
          break;
        case 'rdblquote':
          pushText('”', state);
          break;
        case 'bullet':
          pushText('•', state);
          break;
        default:
          break;
      }
      continue;
    }

    if (skipChars > 0) skipChars -= 1;
    else pushText(ch, state);
    i += 1;
  }

  flushTable();
  if (currentRuns.length > 0 || blocks.length === 0) flushParagraph();
  return blocks;
}
