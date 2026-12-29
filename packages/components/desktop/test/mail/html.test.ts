/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { blocksOf } from '../../src/programs/mail/html/blocks.js';
import { readColor, readStyle } from '../../src/programs/mail/html/css.js';
import { paperOf, type Part } from '../../src/programs/mail/html/paper.js';

const words = (parts: readonly Part[]): string =>
  parts
    .map((part) => {
      switch (part.kind) {
        case 'text':
          return part.inlines
            .map((one) =>
              one.kind === 'run'
                ? one.text
                : one.kind === 'break'
                  ? '/'
                  : one.kind === 'button'
                    ? `[${one.runs.map(({ text }) => text).join('')}]`
                    : '#',
            )
            .join('');
        case 'row':
          return part.cells.map(({ parts: own }) => words(own)).join('|');
        case 'rule':
          return '---';
        case 'item':
          return `${part.sign} ${words(part.parts)}`;
        default:
          return `(${words(part.parts)})`;
      }
    })
    .join('\n');
const read = (html: string): string => words(paperOf(html).parts);

describe('html of messages', () => {
  it('reads paragraphs, breaks and spaces as a browser does', () => {
    expect(read('<p>One\n  <b>two </b> three<br>four<p>five &amp; &#8364;')).toBe(
      'One two three/four\nfive & €',
    );
    expect(read('a <img src="cid:x"> b')).toBe('a # b');
  });

  it('never keeps scripts, hidden text or links that run', () => {
    const paper = paperOf(
      '<style>.x{display:none}</style><script>bad()</script><div class="x">Preheader</div><a href="javascript:bad()" onclick="bad()">Go</a>',
    );
    expect(words(paper.parts)).toBe('Go');
    expect(JSON.stringify(paper.parts)).not.toContain('bad');
  });

  it('knows pictures that lie elsewhere, and those that nobody sees', () => {
    const paper = paperOf(
      '<img src="https://a.example/p.png" width="40"><img src="https://t.example/o" width="1" height="1">',
    );
    expect(paper.remote).toEqual(['https://a.example/p.png']);
    expect(paper.trackers).toBe(1);
  });

  it('lays tables out in rows, with colours of cells and without empty wrappers', () => {
    const { parts, own } = paperOf(
      '<table width="100%"><tr><td><table><tr><td bgcolor="#eee" style="padding:4px 8px">A<td>B</table></table>',
    );
    expect(words(parts)).toBe('A|B');
    expect(own).toBe(true);
    const [row] = parts;
    expect(row?.kind === 'row' && row.cells[0]?.frame.padding).toEqual([4, 8, 4, 8]);
  });

  it('takes rules of style by their weight', () => {
    const { parts } = paperOf(
      '<style>.a p{color:red}p{color:blue}@media(max-width:9px){p{color:lime}}</style><div class="a"><p>x</p></div>',
    );
    const [part] = parts;
    const [run] = part?.kind === 'text' ? part.inlines : [];
    expect(run?.kind === 'run' && run.look.color).toMatchObject({ r: 255, g: 0, b: 0 });
  });

  it('makes buttons, lists, quotes and links of bare addresses', () => {
    expect(
      read('<a style="display:inline-block;background:#06f" href="https://x.example">Buy</a>'),
    ).toBe('[Buy]');
    expect(read('<ol><li>a<li>b</ol><blockquote>c</blockquote>')).toBe('1. a\n2. b\n(c)');
    const [part] = paperOf('See www.example.org/a, or ann@example.org.').parts;
    const links = part?.kind === 'text' ? part.inlines : [];
    expect(links.map((one) => (one.kind === 'run' ? one.look.link : null))).toEqual([
      null,
      'https://www.example.org/a',
      null,
      'mailto:ann@example.org',
      null,
    ]);
  });

  it('reads colours and short sides', () => {
    expect(readColor('rgb(10 20 30 / 50%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(readColor('#abc')).toEqual({ r: 170, g: 187, b: 204, a: 1 });
    expect(readStyle('padding: 1px 2px; background: url(a;b) #fff')).toMatchObject({
      'padding-left': '2px',
      'background-color': '#fff',
    });
  });

  it('writes one empty line on for a paragraph with a break in it', () => {
    const lines = blocksOf('<div>One</div><div><br></div><div>Two<br>Three</div>').map((block) =>
      block.type === 'text' ? block.runs.map(({ text }) => text).join('') : block.type,
    );
    expect(lines).toEqual(['One', '', 'Two', 'Three']);
  });

  it('does not stop at what is badly nested or endless', () => {
    expect(read(`${'<div>'.repeat(5000)}deep`)).toContain('deep');
    expect(read('</b></td><<b>x</i> < y')).toBe('<x < y');
  });
});
