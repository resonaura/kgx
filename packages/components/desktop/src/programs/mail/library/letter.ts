/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { numbered, writePlain, type NameOf } from '../../notes/text/markdown.js';
import type { Block, Face, Highlight, Ink, Run } from '../../notes/text/types.js';

const SIGNS: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};
export const safe = (text: string): string =>
  text.replaceAll(/[&<>"]/g, (sign) => SIGNS[sign] ?? sign);

// A letter goes to programs that know nothing of a theme, so its colours are said in numbers.
const BEHIND: Readonly<Record<Highlight, string>> = {
  gold: '#ffe08a',
  pink: '#ffc2dd',
  orange: '#ffd0a8',
  mint: '#b9f0da',
  blue: '#bfdcff',
};
export const INK_CSS: Readonly<Record<Ink, string>> = {
  red: '#d92d20',
  orange: '#d9730d',
  yellow: '#b58100',
  green: '#1f8a3b',
  teal: '#0f7f8c',
  blue: '#1a66d9',
  violet: '#7a45d1',
  rose: '#cc2f6d',
  gray: '#6e6e73',
};
export const FACE_CSS: Readonly<Record<Face, string>> = {
  serif: 'Georgia, serif',
  mono: 'ui-monospace, Menlo, monospace',
  rounded: 'ui-rounded, sans-serif',
};

function run({ text, marks }: Run, size: number): string {
  let out = safe(text).replaceAll('  ', ' &nbsp;');
  const style = [
    marks.ink && `color:${INK_CSS[marks.ink]}`,
    marks.face && `font-family:${FACE_CSS[marks.face]}`,
    marks.scale && `font-size:${Math.round(size * marks.scale)}px`,
    marks.highlight && `background-color:${BEHIND[marks.highlight]}`,
  ].filter(Boolean);
  if (style.length > 0) out = `<span style="${style.join(';')}">${out}</span>`;
  if (marks.strike) out = `<s>${out}</s>`;
  if (marks.underline) out = `<u>${out}</u>`;
  if (marks.italic) out = `<i>${out}</i>`;
  if (marks.bold) out = `<b>${out}</b>`;
  if (marks.link) out = `<a href="${safe(marks.link)}">${out}</a>`;
  return out;
}

/** The blocks as other programs for mail read them. `sourceOf` says how a picture is named in it. */
export function writeLetter(
  blocks: readonly Block[],
  size: number,
  nameOf: NameOf,
  sourceOf: (file: string) => string | null,
): string {
  const numbers = numbered(blocks);
  const out: string[] = [];
  let list: string | null = null;
  let quote = false;
  const endList = (): void => {
    if (list !== null) out.push(`</${list}>`);
    list = null;
  };
  for (const block of blocks) {
    const text = block.type === 'text' ? block : null;
    if ((text?.quote ?? false) !== quote) {
      endList();
      quote = !quote;
      out.push(quote ? '<blockquote type="cite">' : '</blockquote>');
    }
    const tag =
      text?.kind === 'number'
        ? 'ol'
        : text?.kind === 'bullet' || text?.kind === 'dash'
          ? 'ul'
          : null;
    if (tag !== list) endList();
    if (tag !== null && list === null) {
      const from = numbers.get(block.id) ?? 1;
      out.push(tag === 'ol' && from > 1 ? `<ol start="${from}">` : `<${tag}>`);
      list = tag;
    }
    if (block.type === 'table') {
      const cell = (one: string): string =>
        `<td style="border:1px solid #c8c8cc;padding:4px 8px">${safe(one)}</td>`;
      const rows = block.rows.map((row) => `<tr>${row.map(cell).join('')}</tr>`);
      out.push(`<table style="border-collapse:collapse">${rows.join('')}</table>`);
    } else if (block.type === 'file') {
      const source = sourceOf(block.file);
      const name = safe(nameOf(block.file));
      if (source !== null)
        out.push(`<div><img src="${safe(source)}" alt="${name}" style="max-width:100%"></div>`);
    } else {
      const inner = block.runs.map((one) => run(one, size)).join('') || '<br>';
      const style = [
        block.align !== 'left' && `text-align:${block.align}`,
        block.indent > 0 && `margin-left:${block.indent * 24}px`,
      ].filter(Boolean);
      const looks = style.length > 0 ? ` style="${style.join(';')}"` : '';
      const sign = block.kind === 'check' ? (block.checked ? '☑ ' : '☐ ') : '';
      const own =
        { title: 'h1', heading: 'h2', subheading: 'h3', mono: 'pre' }[String(block.kind)] ?? 'div';
      out.push(`<${tag ? 'li' : own}${looks}>${sign}${inner}</${tag ? 'li' : own}>`);
    }
  }
  endList();
  if (quote) out.push('</blockquote>');
  return out.join('\n');
}

export const pageOf = (inner: string, size: number): string =>
  `<html><head><meta charset="utf-8"></head><body style="font-family:-apple-system,system-ui,sans-serif;font-size:${size}px">\n${inner}\n</body></html>`;

export const plainOf = (blocks: readonly Block[], nameOf: NameOf): string =>
  blocks.length === 0
    ? ''
    : writePlain(blocks, nameOf)
        .split('\n')
        .map((line, at) => {
          const block = blocks[at];
          return block?.type === 'text' && block.quote ? `> ${line}` : line;
        })
        .join('\n');

export const quoted = (text: string): string =>
  text
    .trimEnd()
    .split('\n')
    .map((line) => (line.startsWith('>') ? `>${line}` : `> ${line}`))
    .join('\n');

/** What is in the body of a page, without what could change the page around it. */
export const bodyOf = (html: string): string =>
  (/<body[^>]*>([\s\S]*?)(?:<\/body>|$)/i.exec(html)?.[1] ?? html).replaceAll(
    /<script[\s\S]*?(?:<\/script>|$)/gi,
    '',
  );
