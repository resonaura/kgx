/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { fieldsOf, fillField } from '../../src/programs/viewer/pdf/forms.js';
import { broken } from '../../src/programs/viewer/pdf/looks.js';
import { getField, isDict } from '../../src/programs/viewer/pdf/objects.js';
import { parsePdf } from '../../src/programs/viewer/pdf/parser.js';
import type { PdfDocumentModel } from '../../src/programs/viewer/pdf/types.js';
import { writePdf } from '../../src/programs/viewer/pdf/writer.js';
import { ViewerSession } from '../../src/programs/viewer/session.js';

const latin = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0));

/** A name, a tick, two choices of one, a list, a place that is fixed and one that is hidden. */
const form = latin(`%PDF-1.7
1 0 obj <</Type/Catalog/Pages 2 0 R/AcroForm 9 0 R>> endobj
2 0 obj <</Type/Pages/Kids[3 0 R]/Count 1/MediaBox[0 0 200 300]>> endobj
3 0 obj <</Type/Page/Parent 2 0 R/Annots[10 0 R 11 0 R 13 0 R 14 0 R 15 0 R 16 0 R 17 0 R]>> endobj
9 0 obj <</Fields[10 0 R 11 0 R 12 0 R 15 0 R 16 0 R 17 0 R]/DA(/Helv 0 Tf 0 g)/XFA(<x/>)/NeedAppearances true>> endobj
10 0 obj <</Type/Annot/Subtype/Widget/FT/Tx/T(name)/TU(Your name)/Rect[20 250 120 270]/MaxLen 30/DA(/Helv 9 Tf 0 g)>> endobj
11 0 obj <</Type/Annot/Subtype/Widget/FT/Btn/T(agree)/Rect[20 220 32 232]/AS/Off/AP<</N<</Oui 20 0 R/Off 20 0 R>>>>>> endobj
12 0 obj <</FT/Btn/Ff 49152/T(size)/V/Small/Kids[13 0 R 14 0 R]>> endobj
13 0 obj <</Type/Annot/Subtype/Widget/Parent 12 0 R/Rect[20 190 32 202]/AS/Small/AP<</N<</Small 20 0 R>>>>>> endobj
14 0 obj <</Type/Annot/Subtype/Widget/Parent 12 0 R/Rect[40 190 52 202]/AS/Off/AP<</N<</Large 20 0 R>>>>>> endobj
15 0 obj <</Type/Annot/Subtype/Widget/FT/Ch/Ff 131072/T(land)/Rect[20 160 120 175]/Opt[[(ua)(Ukraine)][(ca)(Canada)]]>> endobj
16 0 obj <</Type/Annot/Subtype/Widget/FT/Tx/Ff 1/T(number)/V(17)/Rect[20 130 120 145]>> endobj
17 0 obj <</Type/Annot/Subtype/Widget/FT/Tx/F 2/T(trap)/Rect[20 100 120 115]>> endobj
20 0 obj <</Type/XObject/Subtype/Form/BBox[0 0 12 12]/Length 0>>
stream

endstream endobj
trailer <</Root 1 0 R>>
%%EOF`);

const fieldsIn = (pdf: PdfDocumentModel) => (pdf.pages[0] ? fieldsOf(pdf.pages[0]) : []);
const named = (pdf: PdfDocumentModel, name: string) => {
  const field = fieldsIn(pdf).find((one) => one.name === name);
  const [page] = pdf.pages;
  if (!field || !page) throw new Error(`There is no ${name}.`);
  return { field, page };
};
const filled = (pdf: PdfDocumentModel, name: string, value: string): PdfDocumentModel => {
  const { field, page } = named(pdf, name);
  return fillField(pdf, page, field, value);
};

describe('the form of a document', () => {
  it('is found with its names, kinds, places and values', async () => {
    const fields = fieldsIn(await parsePdf(form));
    expect(
      fields.map(({ name, kind, value, on, fixed }) => [name, kind, value, on, fixed]),
    ).toEqual([
      ['Your name', 'text', '', '', false],
      ['agree', 'check', '', 'Oui', false],
      ['size', 'radio', 'Small', 'Small', false],
      ['size', 'radio', 'Small', 'Large', false],
      ['land', 'choice', '', '', false],
      ['number', 'text', '17', '', true],
    ]);
    expect(fields[0]).toMatchObject({ longest: 30, size: 9 });
    expect(fields[0]?.box.y).toBeCloseTo(0.1);
    expect(fields[4]?.options).toEqual([
      { value: 'ua', label: 'Ukraine' },
      { value: 'ca', label: 'Canada' },
    ]);
  });

  it('is filled in, and keeps its values in the file and in the paper that is drawn', async () => {
    const empty = await parsePdf(form);
    let pdf = filled(empty, 'Your name', 'Оля (O)');
    pdf = filled(pdf, 'agree', 'Oui');
    pdf = filled(pdf, 'size', 'Large');
    pdf = filled(pdf, 'land', 'ca');
    expect(filled(pdf, 'number', '18')).toBe(pdf);
    const paper = pdf.pages[0]?.source?.file.paper();
    if (!paper) throw new Error('There is no paper.');
    for (const bytes of [writePdf(pdf), paper]) {
      const again = await parsePdf(bytes);
      expect(fieldsIn(again).map(({ value }) => value)).toEqual([
        'Оля (O)',
        'Oui',
        'Large',
        'Large',
        'ca',
        '17',
      ]);
      const text = new TextDecoder('latin1').decode(bytes);
      expect(text).toContain('/AS /Oui');
      expect(text).toContain('/AS /Large');
      expect(text).toContain('(Canada) Tj');
      expect(text).not.toContain('/XFA');
      expect(text).not.toContain('NeedAppearances');
    }
    // What was opened is as it was.
    expect(fieldsIn(empty).map(({ value }) => value)).toEqual(['', '', 'Small', 'Small', '', '17']);
  });

  it('breaks long lines between words', () => {
    expect(broken('one two three\nfour', 40, 10)).toEqual(['one two', 'three', 'four']);
  });

  it('can be undone in the program', async () => {
    const session = new ViewerSession({ read: async () => form, list: async () => [] });
    await session.openById('a.pdf');
    const now = () => {
      const { pdf } = session.state();
      if (!pdf) throw new Error('It is not open.');
      return pdf;
    };
    session.fillField(named(now(), 'agree').field, 'Oui');
    expect(named(now(), 'agree').field.value).toBe('Oui');
    expect(session.state().dirty).toBe(true);
    session.fillField(named(now(), 'agree').field, '');
    expect(named(now(), 'agree').field.value).toBe('Off');
    session.undo();
    session.undo();
    expect(named(now(), 'agree').field.value).toBe('');
    const { catalog } = now().pages[0]?.source?.file ?? {};
    expect(isDict(catalog) && getField(catalog, 'AcroForm')).toMatchObject({ ref: 9 });
  });
});
