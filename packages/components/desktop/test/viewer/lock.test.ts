/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { lockPdf, unlockPdf } from '../../src/programs/viewer/pdf/lock.js';
import { parsePdf } from '../../src/programs/viewer/pdf/parser.js';
import { picturePdf } from '../../src/programs/viewer/pdf/picture.js';
import { createBlankPdfPage, writePdf } from '../../src/programs/viewer/pdf/writer.js';

const textOf = (bytes: Uint8Array): string => Buffer.from(bytes).toString('latin1');
const page = { ...createBlankPdfPage('p'), stream: 'BT /F1 12 Tf 30 200 Td (Secret plan) Tj ET' };
const plain = writePdf({ title: 'Plans', author: 'Me', subject: '', pages: [page] });

async function open(bytes: Uint8Array, password: string): Promise<string> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(bytes), password, verbosity: 0 }).promise;
  const { items } = await (await doc.getPage(1)).getTextContent();
  return items.map((item) => ('str' in item ? item.str : '')).join('');
}

describe('a protected PDF', () => {
  it('says nothing without its password, and another reader opens it with it', async () => {
    const locked = await lockPdf(plain, 'пароль 1');
    expect(textOf(locked)).not.toContain('Secret plan');
    expect(textOf(locked)).not.toContain('Plans');
    await expect(open(locked, 'wrong')).rejects.toThrow(/password/i);
    await expect(open(locked, 'пароль 1')).resolves.toBe('Secret plan');
  });

  it('is an ordinary document again for whom has the password', async () => {
    const locked = await lockPdf(plain, 'one');
    expect(await unlockPdf(locked, 'two')).toBeNull();
    const again = await unlockPdf(locked, 'one');
    if (!again) throw new Error('It did not open.');
    const { title, pages, file } = await parsePdf(again);
    expect(title).toBe('Plans');
    expect(file?.encrypted).toBe(false);
    expect(pages[0]?.stream).toContain('(Secret plan) Tj');
  });

  it('leaves files alone that have no protection', async () => {
    expect(await unlockPdf(plain, 'one')).toBeNull();
  });
});

describe('a picture as a document', () => {
  it('has a page of the size the picture has on paper, and keeps its holes', async () => {
    const pixels = new Uint8Array(4 * 2 * 4).fill(200);
    const bytes = picturePdf({ width: 4, height: 2, pixels, jpeg: null, dpi: 144 }, 'Ridge');
    const { pages, title } = await parsePdf(bytes);
    expect([pages[0]?.width, pages[0]?.height, title]).toEqual([2, 1, 'Ridge']);
    expect(textOf(bytes)).toContain('/SMask');
    const solid = Uint8Array.from(pixels, (value, at) => (at % 4 === 3 ? 255 : value));
    const whole = picturePdf({ width: 4, height: 2, pixels: solid, jpeg: null, dpi: 72 }, 'Ridge');
    expect(textOf(whole)).not.toContain('/SMask');
  });
});
