/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parsePdf } from '../../src/programs/viewer/pdf/parser.js';
import { writePdf } from '../../src/programs/viewer/pdf/writer.js';
import type { MarkupItem } from '../../src/programs/viewer/types.js';

const ascii = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, 'latin1'));
const textOf = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');

/** Like those of browsers and offices: objects packed in a stream, and a table that is one too. */
function packedPdf(): Uint8Array {
  const packed: readonly (readonly [number, string])[] = [
    [1, '<< /Type /Catalog /Pages 2 0 R >>'],
    [
      2,
      '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /MediaBox [10 20 210 320] /Resources 5 0 R >>',
    ],
    [3, '<< /Type /Page /Parent 2 0 R /Contents 7 0 R /Annots [6 0 R] >>'],
    [4, '<< /Type /Page /Parent 2 0 R /Contents 7 0 R /Rotate 90 >>'],
    [5, '<< /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Courier >> >> >>'],
    [6, '<< /Type /Annot /Subtype /Link /Rect [20 20 60 40] /Dest [4 0 R /Fit] >>'],
  ];
  let at = 0;
  const places = packed.map(([id, text]) => {
    const place = `${id} ${at}`;
    at += text.length + 1;
    return place;
  });
  const head = `${places.join(' ')} `;
  const objects = deflateSync(ascii(`${head}${packed.map(([, text]) => text).join(' ')} `));
  const content = deflateSync(ascii('BT /F1 12 Tf 30 200 Td (Packed words) Tj ET'));
  const parts: Uint8Array[] = [ascii('%PDF-1.5\n')];
  const size = (): number => parts.reduce((sum, part) => sum + part.length, 0);
  const starts: number[] = [];
  const stream = (id: number, dict: string, data: Uint8Array): void => {
    starts[id] = size();
    parts.push(ascii(`${id} 0 obj\n<< ${dict} /Length ${data.length} >>\nstream\n`));
    parts.push(data, ascii('\nendstream\nendobj\n'));
  };
  stream(7, '/Filter /FlateDecode', content);
  stream(8, `/Type /ObjStm /N 6 /First ${head.length} /Filter /FlateDecode`, objects);
  const table = size();
  const rows = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => {
    if (id === 0) return [0, 0, 0, 0];
    if (id <= 6) return [2, 0, 8, id - 1];
    const start = id === 9 ? table : (starts[id] ?? 0);
    return [1, start >> 8, start & 255, 0];
  });
  const row = '/Type /XRef /Size 10 /W [1 2 1] /Root 1 0 R /Filter /FlateDecode';
  stream(9, row, deflateSync(new Uint8Array(rows.flat())));
  parts.push(ascii(`startxref\n${table}\n%%EOF`));
  return new Uint8Array(Buffer.concat(parts));
}

const rect: MarkupItem = {
  id: 'r',
  kind: 'rect',
  x: 0.1,
  y: 0.2,
  width: 0.3,
  height: 0.1,
  color: '#ff3b30',
  strokeWidth: 3,
  opacity: 1,
};

describe('PDF files of other programs', () => {
  it('reads packed objects and what pages inherit', async () => {
    const { pages } = await parsePdf(packedPdf());
    expect(pages.map(({ width, height, rotation }) => [width, height, rotation])).toEqual([
      [200, 300, 0],
      [200, 300, 90],
    ]);
    expect(pages[0]?.stream).toContain('(Packed words) Tj');
  });

  it('keeps fonts, links and words when it is saved, and markup as markup', async () => {
    const first = await parsePdf(packedPdf());
    const [one, two] = first.pages;
    if (!one || !two) throw new Error('The pages are missing.');
    const saved = writePdf({
      ...first,
      title: 'Отчёт — 2026',
      pages: [{ ...two, markup: [rect] }, one],
    });
    const text = textOf(saved);
    expect(text).toContain('/Courier');
    expect(text).toContain('/Link');
    const again = await parsePdf(saved);
    expect(again.title).toBe('Отчёт — 2026');
    expect(again.pages.map(({ rotation }) => rotation)).toEqual([90, 0]);
    expect(again.pages[0]?.markup).toEqual([rect]);
    expect(again.pages[1]?.stream).toContain('(Packed words) Tj');

    // Taken away again, the page is as it was before: nothing of it stays in the drawing.
    const [turned, ...rest] = again.pages;
    if (!turned) throw new Error('The page is missing.');
    const clean = await parsePdf(
      writePdf({ ...again, pages: [{ ...turned, markup: [] }, ...rest] }),
    );
    expect(clean.pages[0]?.markup).toEqual([]);
    expect(clean.pages[0]?.stream.trim()).toBe(one.stream.trim());
  });

  it('says that a damaged file cannot be read', async () => {
    await expect(parsePdf(ascii('%PDF-1.7\nnothing here'))).rejects.toThrow();
  });
});
