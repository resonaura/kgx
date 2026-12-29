/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import {
  FILTERS,
  FilterBook,
  filterPixels,
  tinted,
  type ColorFilter,
} from '../../src/programs/filters/filter.js';
import { filterPdf } from '../../src/programs/filters/pdf.js';
import { picturePdf } from '../../src/programs/viewer/pdf/picture.js';
import { decodeStream, readPdfObjects } from '../../src/programs/viewer/pdf/file.js';
import { isDict, isStream, latin1, nameOf } from '../../src/programs/viewer/pdf/objects.js';

const filter = (id: string): ColorFilter => {
  const found = FILTERS.find((one) => one.id === id);
  if (!found) throw new Error(`There is no filter ${id}.`);
  return found;
};
const PICTURE = { width: 1, height: 1, pixels: Uint8Array.of(255, 0, 0, 255), dpi: 72 };
const store = () => {
  let text: string | null = null;
  return { load: () => text, save: (next: string) => void (text = next) };
};

describe('a filter of colours', () => {
  it('keeps the light of a colour and takes the hue', () => {
    const [r, g, b] = tinted([1, 0, 0], [0.5, 0.5, 0.5]);
    expect([r, g, b]).toEqual([expect.closeTo(0.3), expect.closeTo(0.3), expect.closeTo(0.3)]);
    // Nothing is brighter than white or darker than black.
    expect(tinted([1, 1, 1], [0.6, 0.49, 0.35])).toEqual(
      [1, 1, 1].map((one) => expect.closeTo(one)),
    );
    expect(tinted([0, 0, 0], [0.6, 0.49, 0.35])).toEqual([0, 0, 0]);
  });
  it('changes pixels and leaves their holes', () => {
    const pixels = Uint8Array.of(255, 0, 0, 7, 0, 0, 0, 255);
    filterPixels(pixels, filter('mono'));
    expect([...pixels]).toEqual([77, 77, 77, 7, 0, 0, 0, 255]);
    filterPixels(pixels, filter('lighter'));
    expect(Array.from(pixels.slice(4))).toEqual([64, 64, 64, 255]);
    const same = Uint8Array.of(1, 2, 3, 4);
    filterPixels(same, filter('small'));
    expect([...same]).toEqual([1, 2, 3, 4]);
  });
});

describe('a document through a filter', () => {
  it('has a sheet over each page, and its own drawing below it', async () => {
    const before = picturePdf({ ...PICTURE, jpeg: null }, 'Red');
    const { objects, deref } = await readPdfObjects(await filterPdf(before, filter('sepia')));
    const page = [...objects.values()].find(
      (one) => isDict(one) && nameOf(one.entries.Type) === 'Page',
    );
    if (!isDict(page) || !Array.isArray(page.entries.Contents)) throw new Error('No page.');
    const texts = await Promise.all(
      page.entries.Contents.map(deref)
        .filter(isStream)
        .map(async (one) => latin1(await decodeStream(one))),
    );
    expect(texts).toHaveLength(3);
    expect(texts[1]).toContain('/Picture Do');
    expect(texts[2]).toContain('/KgxTint gs 0.6 0.49 0.35 rg 0 0 1 1 re f');
    const resources = deref(page.entries.Resources);
    expect(isDict(resources) && Object.keys(resources.entries)).toEqual(['XObject', 'ExtGState']);
  });
  it('takes a smaller picture only where it is smaller', async () => {
    const jpeg = new Uint8Array(100);
    const before = picturePdf({ ...PICTURE, jpeg }, 'Red');
    const sizes = async (length: number) => {
      const shrink = vi.fn(() =>
        Promise.resolve({ bytes: new Uint8Array(length), width: 9, height: 9 }),
      );
      const { objects } = await readPdfObjects(await filterPdf(before, filter('small'), shrink));
      expect(shrink).toHaveBeenCalledWith(expect.anything(), 1024, 0.5);
      const found = [...objects.values()].filter(isStream);
      return found.find(({ dict }) => nameOf(dict.entries.Subtype) === 'Image');
    };
    expect((await sizes(40))?.bytes).toHaveLength(40);
    expect((await sizes(40))?.dict.entries.Width).toBe(9);
    expect((await sizes(400))?.bytes).toHaveLength(100);
  });
});

describe('the filters of a person', () => {
  it('are kept beside those of the system, for other programs too', () => {
    const kept = store();
    const [book, other] = [new FilterBook(kept), new FilterBook(kept)];
    const id = book.add('Mine', filter('sepia'));
    book.change(id, { strength: 0.5 });
    expect(other.find(id)).toBeUndefined();
    other.refresh();
    expect(other.find(id)).toMatchObject({ name: 'Mine', strength: 0.5, tint: [0.6, 0.49, 0.35] });
    expect(book.state()).toHaveLength(FILTERS.length + 1);
    book.remove(id);
    expect(book.state()).toHaveLength(FILTERS.length);
  });
  it('are read with care', () => {
    const read = (text: string) => new FilterBook({ load: () => text, save: () => undefined });
    expect(read('no').state()).toHaveLength(FILTERS.length);
    const odd = { filters: [{ id: 'x', name: 'X', light: 9, tint: [2, 'a', 0] }, 5] };
    expect(read(JSON.stringify(odd)).find('x')).toMatchObject({ light: 1, tint: [1, 0, 0] });
  });
});
