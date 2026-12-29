/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { paperOf, paperOfRegion, sizeOf } from '../../src/core/printing.js';
import { arrange, MARGIN, readRange } from '../../src/programs/print/paper/arrange.js';
import { flowPdf } from '../../src/programs/print/paper/flow.js';
import { impose } from '../../src/programs/print/paper/impose.js';
import { parsePdf } from '../../src/programs/viewer/pdf/parser.js';

const A4 = sizeOf(paperOf('iso_a4_210x297mm'));
const none = () => Promise.resolve(null);
const long = (count: number): string =>
  Array.from({ length: count }, (_, at) => `<p>Line ${at + 1}</p>`).join('');

describe('pages that are asked for', () => {
  it('reads single pages, ranges and open ends', () => {
    expect(readRange('', 3)).toEqual([0, 1, 2]);
    expect(readRange('1-3, 5', 6)).toEqual([0, 1, 2, 4]);
    expect(readRange('4-', 6)).toEqual([3, 4, 5]);
    expect(readRange('-2', 6)).toEqual([0, 1]);
    expect(readRange('2, 2, 1', 6)).toEqual([0, 1]);
  });
  it('says when nothing can be printed', () => {
    for (const text of ['0', 'a', '9', '3-1', '-']) expect(readRange(text, 6)).toBeNull();
  });
});

describe('paper', () => {
  it('follows the region', () => {
    expect(paperOfRegion('CA')).toBe('na_letter_8.5x11in');
    expect(paperOfRegion('DE')).toBe('iso_a4_210x297mm');
  });
});

describe('pages on sheets', () => {
  const how = { paper: A4, landscape: false, perSheet: 1, scale: 'fit' } as const;
  it('leaves a page that was laid out for the sheet as it is', () => {
    const [sheet] = arrange([A4], { ...how, pages: [0] });
    expect(sheet?.pages[0]).toEqual({ page: 0, x: 0, y: 0, scale: 1 });
  });
  it('fits a large page into the margins and puts it in the middle', () => {
    const size = { width: A4.width * 2, height: A4.height };
    const [sheet] = arrange([size], { ...how, pages: [0] });
    const placed = sheet?.pages[0];
    expect(placed?.x).toBeCloseTo(MARGIN);
    expect((placed?.y ?? 0) * 2 + size.height * (placed?.scale ?? 0)).toBeCloseTo(A4.height);
  });
  it('puts two upright pages beside each other on a lying sheet, inside of it', () => {
    const sheets = arrange([A4, A4, A4], { ...how, perSheet: 2, pages: [0, 1, 2] });
    expect(sheets.map(({ pages }) => pages.map(({ page }) => page))).toEqual([[0, 1], [2]]);
    const [first] = sheets;
    expect(first?.width).toBe(A4.height);
    for (const { x, y, scale } of first?.pages ?? []) {
      expect(x).toBeGreaterThanOrEqual(MARGIN - 0.01);
      expect(y).toBeGreaterThanOrEqual(MARGIN - 0.01);
      expect(x + A4.width * scale).toBeLessThanOrEqual((first?.width ?? 0) - MARGIN + 0.01);
    }
  });
});

describe('text on paper', () => {
  it('goes on over as many pages as it needs', async () => {
    const one = await parsePdf(await flowPdf('<h1>Title</h1><p>Hello</p>', 'Note', A4, none));
    expect(one.pages).toHaveLength(1);
    expect(one.title).toBe('Note');
    expect(one.pages[0]?.stream).toContain('Hello');
    const many = await parsePdf(await flowPdf(long(200), 'Long', A4, none));
    expect(many.pages.length).toBeGreaterThan(2);
    const text = many.pages.map(({ stream }) => stream).join('');
    for (const at of [1, 100, 200]) expect(text).toContain(`Line ${at}`);
  });
  it('never asks for a picture that lies elsewhere', async () => {
    const asked: string[] = [];
    await flowPdf('<p><img src="https://example.org/a.png" alt="A"></p>', 'Letter', A4, (src) => {
      asked.push(src);
      return none();
    });
    expect(asked).toEqual([]);
  });
});

describe('a new document of the sheets', () => {
  it('holds only the pages that were asked for and can be read again', async () => {
    const model = await parsePdf(await flowPdf(long(200), 'Long', A4, none));
    const sizes = model.pages.map(({ width, height }) => ({ width, height }));
    const sheets = arrange(sizes, {
      paper: A4,
      landscape: false,
      perSheet: 2,
      scale: 'fit',
      pages: [0, 1],
    });
    const seen = await parsePdf(await impose(model, sheets));
    expect(seen.pages).toHaveLength(1);
    expect(seen.pages[0]?.width).toBeCloseTo(A4.height, 1);
    const sent = await parsePdf(await impose(model, sheets, { forPrinter: true }));
    expect(sent.pages[0]?.width).toBeCloseTo(A4.width, 1);
    const whole = arrange(sizes, {
      paper: A4,
      landscape: false,
      perSheet: 1,
      scale: 'fit',
      pages: sizes.map((_, at) => at),
    });
    const [few, all] = [await impose(model, sheets), await impose(model, whole)];
    expect(few.length).toBeLessThan(all.length);
  });
});
