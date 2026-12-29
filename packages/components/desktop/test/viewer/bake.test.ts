/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { bakeMarkup } from '../../src/programs/viewer/pdf/bake.js';
import { parsePdf } from '../../src/programs/viewer/pdf/parser.js';
import { createBlankPdfPage, writePdf } from '../../src/programs/viewer/pdf/writer.js';
import type { MarkupItem } from '../../src/programs/viewer/types.js';

const base = { id: 'm', color: '#ff0000', strokeWidth: 2, opacity: 1 } as const;
const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.1 } as const;

const contentOf = (item: MarkupItem): string =>
  bakeMarkup({ ...createBlankPdfPage('p', 100, 200), markup: [item] }).content;

describe('markup written into a page', () => {
  it('draws a bubble as one outline that reaches the end of its tail', () => {
    const content = contentOf({ ...base, ...box, kind: 'callout', tailX: 0.2, tailY: 0.5 });
    // The tail is at 20, 100 of a page of 100 by 200 that counts from below.
    expect(content).toContain('20 100 l');
    expect(content).toMatch(/ h\nS/);
  });

  it('fills a shape with its own colour, not that of the line', () => {
    const content = contentOf({ ...base, ...box, kind: 'rect', fill: '#0000ff' });
    expect(content).toContain('1 0 0 RG');
    expect(content).toMatch(/0 0 1 rg\n10 160 20 20 re\nB/);
  });

  it('tints a shape that has no colour of its own inside', () => {
    const content = contentOf({ ...base, ...box, kind: 'ellipse', filled: true });
    expect(content).toMatch(/q\n\/YVG30 gs\n[^\n]+ h\nf\nQ\n[^\n]+ h\nS/);
  });

  it('writes words in the chosen font, which the file has', async () => {
    const text = { ...base, kind: 'text', x: 0.1, y: 0.2, text: 'Hi', fontSize: 12 } as const;
    expect(contentOf(text)).toContain('/YVF2 12 Tf');
    expect(contentOf({ ...text, font: 'serif', italic: true })).toContain('/YVF12 12 Tf');
    expect(contentOf({ ...text, font: 'mono', bold: false })).toContain('/YVF3 12 Tf');
    const page = {
      ...createBlankPdfPage('p'),
      markup: [{ ...text, font: 'serif', italic: true } as const],
    };
    const bytes = writePdf({ title: 'T', author: '', subject: '', pages: [page] });
    expect(Buffer.from(bytes).toString('latin1')).toContain('/Times-BoldItalic');
    expect((await parsePdf(bytes)).pages).toHaveLength(1);
  });

  it('puts shorter lines in the middle of the longest', () => {
    const content = contentOf({
      ...base,
      kind: 'text',
      x: 0,
      y: 0.5,
      text: 'wwwwwwww\nww',
      fontSize: 10,
      font: 'mono',
      align: 'center',
    });
    const starts = [...content.matchAll(/Tf (\S+) \S+ Td/g)].map((found) => Number(found[1]));
    expect(starts[0]).toBe(0);
    expect(starts[1]).toBeGreaterThan(10);
  });
});
