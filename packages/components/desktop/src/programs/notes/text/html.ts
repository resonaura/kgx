/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { numbered, type NameOf } from './markdown.js';
import type { Block, Highlight, Run } from './types.js';

const SIGNS: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};
const safe = (text: string): string => text.replaceAll(/[&<>"]/g, (sign) => SIGNS[sign] ?? sign);

const COLORS: Readonly<Record<Highlight, string>> = {
  gold: '#ffe08a',
  pink: '#ffc2dd',
  orange: '#ffd0a8',
  mint: '#b9f0da',
  blue: '#bfdcff',
};

function run({ text, marks }: Run): string {
  let out = safe(text);
  if (marks.highlight) out = `<mark style="background:${COLORS[marks.highlight]}">${out}</mark>`;
  if (marks.strike) out = `<s>${out}</s>`;
  if (marks.underline) out = `<u>${out}</u>`;
  if (marks.italic) out = `<em>${out}</em>`;
  if (marks.bold) out = `<strong>${out}</strong>`;
  if (marks.link) out = `<a href="${safe(marks.link)}">${out}</a>`;
  return out;
}

/** A page of its own, for a browser that prints it too. `dataOf` gives a picture as a data URL. */
export function writeHtml(
  title: string,
  blocks: readonly Block[],
  nameOf: NameOf,
  dataOf: (file: string) => string | undefined,
): string {
  const numbers = numbered(blocks);
  const body = blocks.map((block) => {
    if (block.type === 'table') {
      const rows = block.rows.map(
        (row) => `<tr>${row.map((cell) => `<td>${safe(cell)}</td>`).join('')}</tr>`,
      );
      return `<table>${rows.join('')}</table>`;
    }
    if (block.type === 'file') {
      const [name, data] = [safe(nameOf(block.file)), dataOf(block.file)];
      return data?.startsWith('data:image/')
        ? `<p><img src="${safe(data)}" alt="${name}"></p>`
        : `<p>${name}</p>`;
    }
    const sign = {
      bullet: '•',
      dash: '–',
      number: `${numbers.get(block.id) ?? 1}.`,
      check: block.checked ? '☑' : '☐',
    };
    const tag =
      { title: 'h1', heading: 'h2', subheading: 'h3', mono: 'pre' }[String(block.kind)] ?? 'p';
    const inner = `${block.kind in sign ? `${sign[block.kind as keyof typeof sign]} ` : ''}${block.runs.map(run).join('') || '<br>'}`;
    const style = `margin-left:${block.indent * 1.6}em;text-align:${block.align}`;
    const line = `<${tag} style="${style}">${inner}</${tag}>`;
    return block.quote ? `<blockquote>${line}</blockquote>` : line;
  });
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${safe(title)}</title><style>
body{font:15px/1.45 system-ui,sans-serif;max-width:44em;margin:3em auto;padding:0 1.5em}
p,h1,h2,h3,pre{margin:.2em 0}blockquote{margin:0;padding-left:1em;border-left:3px solid #ccc}
table{border-collapse:collapse;margin:.6em 0}td{border:1px solid #ccc;padding:.35em .6em;white-space:pre-wrap}
img{max-width:100%}</style></head><body>
${body.join('\n')}
</body></html>
`;
}
