/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { joinRuns, textOf } from '../model/runs.js';
import {
  ruleBlock,
  tableBlock,
  textBlock,
  type Alignment,
  type Block,
  type BlockKind,
  type Highlight,
  type Marks,
  type Run,
  type TextColor,
} from '../model/types.js';
import { decodeXmlEntities, escapeXml } from './xml.js';

const HIGHLIGHT_CSS: Readonly<Record<Highlight, string>> = {
  gold: '#ffe08a',
  pink: '#ffc2dd',
  orange: '#ffd0a8',
  mint: '#b9f0da',
  blue: '#bfdcff',
};

const TEXT_COLOR_CSS: Readonly<Record<Exclude<TextColor, 'default'>, string>> = {
  muted: '#6e7380',
  red: '#dc3a34',
  orange: '#e1761c',
  amber: '#c49112',
  green: '#2e9e56',
  teal: '#1c98a0',
  blue: '#2674e8',
  violet: '#864ede',
  pink: '#d83e8e',
};

function safeUrl(url: string): string | undefined {
  const trimmed = url.trim();
  return /^https?:|^mailto:/i.test(trimmed) ? trimmed : undefined;
}

function renderRunHtml({ text, marks }: Run): string {
  let out = escapeXml(text);
  const styles: string[] = [];
  if (marks.customColor) styles.push(`color:${escapeXml(marks.customColor)}`);
  else if (marks.color && marks.color !== 'default') {
    styles.push(`color:${TEXT_COLOR_CSS[marks.color]}`);
  }
  if (marks.size) styles.push(`font-size:${marks.size}px`);
  if (marks.font === 'mono') styles.push('font-family:ui-monospace,Menlo,monospace');
  else if (marks.font === 'display') styles.push('font-family:Georgia,serif');
  if (marks.highlight)
    styles.push(`background:${HIGHLIGHT_CSS[marks.highlight]};padding:0 2px;border-radius:3px`);

  if (marks.code) out = `<code>${out}</code>`;
  if (marks.strike) out = `<s>${out}</s>`;
  if (marks.underline) out = `<u>${out}</u>`;
  if (marks.italic) out = `<em>${out}</em>`;
  if (marks.bold) out = `<strong>${out}</strong>`;
  if (styles.length > 0) out = `<span style="${styles.join(';')}">${out}</span>`;
  if (marks.link) {
    const href = safeUrl(marks.link);
    if (href) out = `<a href="${escapeXml(href)}">${out}</a>`;
  }
  return out;
}

/** Exports rich blocks into a clean, self-contained HTML5 document (also used for printing). */
export function writeHtmlDocument(title: string, blocks: readonly Block[]): string {
  const parts: string[] = [];
  let num = 0;

  for (const block of blocks) {
    if (block.type === 'rule') {
      num = 0;
      parts.push('<hr>');
      continue;
    }
    if (block.type === 'table') {
      num = 0;
      const rows = block.rows
        .map((row, rowIdx) => {
          const cellTag = block.headerRow && rowIdx === 0 ? 'th' : 'td';
          return `<tr>${row.map((cell) => `<${cellTag}>${escapeXml(cell)}</${cellTag}>`).join('')}</tr>`;
        })
        .join('');
      parts.push(`<table>${rows}</table>`);
      continue;
    }

    if (block.kind === 'number') num += 1;
    else num = 0;

    const tag =
      (
        {
          title: 'h1',
          heading: 'h2',
          subheading: 'h3',
          h3: 'h4',
          mono: 'pre',
        } as Readonly<Record<string, string>>
      )[block.kind] ?? 'p';

    const prefix =
      block.kind === 'bullet'
        ? '• '
        : block.kind === 'dash'
          ? '– '
          : block.kind === 'number'
            ? `${num}. `
            : block.kind === 'check'
              ? block.checked
                ? '☑ '
                : '☐ '
              : '';

    const styles = [`text-align:${block.align}`];
    if (block.indent > 0) styles.push(`margin-left:${block.indent * 1.5}em`);
    if (block.spacing) styles.push(`line-height:${block.spacing}`);
    const inner = `${prefix}${block.runs.map(renderRunHtml).join('') || '<br>'}`;
    const line = `<${tag} style="${styles.join(';')}">${inner}</${tag}>`;
    parts.push(block.quote ? `<blockquote>${line}</blockquote>` : line);
  }

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeXml(title)}</title><style>
body{font:15px/1.5 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;max-width:48em;margin:2.5em auto;padding:0 1.5em;color:#1d1d1f}
h1{font-size:1.8em;margin:.4em 0}h2{font-size:1.4em;margin:.5em 0}h3{font-size:1.18em;margin:.4em 0}
p{margin:.25em 0}pre{font:13px/1.5 ui-monospace,Menlo,monospace;background:#f4f4f6;padding:.6em .8em;border-radius:6px;white-space:pre-wrap}
code{font-family:ui-monospace,Menlo,monospace;background:#f0f0f3;padding:1px 4px;border-radius:4px;font-size:.92em}
blockquote{margin:.4em 0;padding-left:1em;border-left:3px solid #c5c7cc;color:#555}
table{border-collapse:collapse;margin:.7em 0;width:100%}th,td{border:1px solid #d4d6dc;padding:.4em .65em;text-align:left}
th{background:#f5f6f8;font-weight:600}hr{border:0;border-top:1px solid #d8dade;margin:1.2em 0}
</style></head><body>
${parts.join('\n')}
</body></html>
`;
}

function parseInlineCss(style: string): Partial<Marks> & { align?: Alignment } {
  const out: Record<string, unknown> = {};
  for (const decl of style.split(';')) {
    const colon = decl.indexOf(':');
    if (colon < 0) continue;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (prop === 'font-weight' && (/bold/i.test(val) || Number(val) >= 600)) out.bold = true;
    else if (prop === 'font-style' && /italic|oblique/i.test(val)) out.italic = true;
    else if (prop === 'text-decoration') {
      if (/underline/i.test(val)) out.underline = true;
      if (/line-through/i.test(val)) out.strike = true;
    } else if (prop === 'color' && /^#[0-9a-fA-F]{6}$/.test(val)) {
      out.customColor = val;
    } else if (prop === 'background' || prop === 'background-color') {
      if (val !== '' && val !== 'transparent') out.highlight = 'gold';
    } else if (prop === 'font-size') {
      const num = /^(\d+(?:\.\d+)?)\s*(px|pt)?/i.exec(val);
      if (num?.[1]) {
        const px = num[2]?.toLowerCase() === 'pt' ? Number(num[1]) * 1.333 : Number(num[1]);
        if (px >= 8 && px <= 72) out.size = Math.round(px);
      }
    } else if (prop === 'font-family') {
      if (/mono|courier|menlo|consolas/i.test(val)) out.font = 'mono';
      else if (/serif|georgia|times/i.test(val)) out.font = 'display';
    } else if (prop === 'text-align') {
      if (val === 'center' || val === 'right' || val === 'left') out.align = val;
    }
  }
  return out as Partial<Marks> & { align?: Alignment };
}

function readAttr(tagAttrs: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = re.exec(tagAttrs);
  return match ? decodeXmlEntities(match[1] ?? match[2] ?? match[3] ?? '') : undefined;
}

/** Parses HTML into rich Editor blocks while safely stripping `<script>`, `<style>`, and `<head>`. */
export function readHtmlDocument(source: string): readonly Block[] {
  const cleaned = source
    .replace(/<head\b[\s\S]*?<\/head>/gi, '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const blocks: Block[] = [];
  let runs: Run[] = [];
  let kind: BlockKind = 'body';
  let align: Alignment = 'left';
  let quote = false;
  let listStack: ('ul' | 'ol')[] = [];
  const markStack: Marks[] = [{}];

  let inTable = false;
  let tableRows: string[][] = [];
  let currentRow: string[] = [];
  let inCell = false;
  let cellText = '';
  let inPre = false;

  const flushRuns = (): void => {
    const joined = joinRuns(runs);
    if (joined.length > 0 || kind !== 'body') {
      blocks.push(
        textBlock(kind, joined, {
          align,
          quote,
          indent: Math.max(0, listStack.length - 1),
        }),
      );
    }
    runs = [];
    kind = 'body';
    align = 'left';
  };

  const tokenRe = /<(\/?)([a-zA-Z][\w:-]*)([^>]*)>|([^<]+)/g;
  let match = tokenRe.exec(cleaned);
  while (match) {
    const [, closing, rawTag, rawAttrs = '', textPart] = match;
    if (textPart !== undefined) {
      const decoded = decodeXmlEntities(textPart);
      const value = inPre ? decoded : decoded.replace(/\s+/g, ' ');
      if (inCell) {
        cellText += value;
      } else if (value !== '' && (inPre || value !== ' ' || runs.length > 0)) {
        const currentMarks = markStack.at(-1) ?? {};
        runs.push({ text: value, marks: currentMarks });
      }
      match = tokenRe.exec(cleaned);
      continue;
    }

    const tag = (rawTag ?? '').toLowerCase();
    const isClose = closing === '/';
    const selfClose = rawAttrs.trimEnd().endsWith('/');

    if (!isClose) {
      const css = readAttr(rawAttrs, 'style');
      const parsedCss = css ? parseInlineCss(css) : {};
      if (tag === 'hr') {
        flushRuns();
        blocks.push(ruleBlock());
      } else if (tag === 'br') {
        if (inCell) cellText += '\n';
        else flushRuns();
      } else if (tag === 'table') {
        flushRuns();
        inTable = true;
        tableRows = [];
      } else if (tag === 'tr' && inTable) {
        currentRow = [];
      } else if ((tag === 'td' || tag === 'th') && inTable) {
        inCell = true;
        cellText = '';
      } else if (tag === 'ul' || tag === 'ol') {
        flushRuns();
        listStack = [...listStack, tag];
      } else if (tag === 'blockquote') {
        flushRuns();
        quote = true;
      } else if (tag === 'pre') {
        flushRuns();
        inPre = true;
        kind = 'mono';
      } else if (/^h[1-6]$/.test(tag) || tag === 'p' || tag === 'div' || tag === 'li') {
        if (runs.length > 0) flushRuns();
        if (tag === 'h1') kind = 'title';
        else if (tag === 'h2') kind = 'heading';
        else if (tag === 'h3') kind = 'subheading';
        else if (tag === 'h4' || tag === 'h5' || tag === 'h6') kind = 'h3';
        else if (tag === 'li') kind = listStack.at(-1) === 'ol' ? 'number' : 'bullet';
        else kind = 'body';
        if (parsedCss.align) align = parsedCss.align;
      } else if (!selfClose) {
        const parent = markStack.at(-1) ?? {};
        const { align: _ignored, ...cssMarks } = parsedCss;
        const next: Record<string, unknown> = { ...parent, ...cssMarks };
        if (tag === 'b' || tag === 'strong') next.bold = true;
        else if (tag === 'i' || tag === 'em') next.italic = true;
        else if (tag === 'u') next.underline = true;
        else if (tag === 's' || tag === 'del' || tag === 'strike') next.strike = true;
        else if (tag === 'code') next.code = true;
        else if (tag === 'mark') next.highlight = 'gold';
        else if (tag === 'a') {
          const href = readAttr(rawAttrs, 'href');
          const safe = href ? safeUrl(href) : undefined;
          if (safe) next.link = safe;
        }
        markStack.push(next as Marks);
      }
    } else {
      if ((tag === 'td' || tag === 'th') && inCell) {
        currentRow.push(cellText.trim());
        inCell = false;
      } else if (tag === 'tr' && inTable) {
        if (currentRow.length > 0) tableRows.push(currentRow);
      } else if (tag === 'table' && inTable) {
        if (tableRows.length > 0) {
          const cols = Math.max(1, ...tableRows.map((r) => r.length));
          blocks.push(
            tableBlock(
              tableRows.map((r) => Array.from({ length: cols }, (_, idx) => r[idx] ?? '')),
              true,
            ),
          );
        }
        inTable = false;
      } else if (tag === 'ul' || tag === 'ol') {
        flushRuns();
        listStack = listStack.slice(0, -1);
      } else if (tag === 'blockquote') {
        flushRuns();
        quote = false;
      } else if (tag === 'pre') {
        const text = textOf(runs);
        runs = [];
        inPre = false;
        for (const line of text.replace(/\n$/, '').split('\n')) {
          blocks.push(textBlock('mono', line));
        }
        kind = 'body';
      } else if (/^h[1-6]$/.test(tag) || tag === 'p' || tag === 'div' || tag === 'li') {
        flushRuns();
      } else if (
        [
          'b',
          'strong',
          'i',
          'em',
          'u',
          's',
          'del',
          'strike',
          'code',
          'mark',
          'a',
          'span',
          'font',
        ].includes(tag) &&
        markStack.length > 1
      ) {
        markStack.pop();
      }
    }
    match = tokenRe.exec(cleaned);
  }

  flushRuns();
  return blocks.length > 0 ? blocks : [textBlock('body')];
}
