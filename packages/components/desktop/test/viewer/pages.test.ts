/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { encodePng } from '../../src/programs/media/png.js';
import type { ImportedFile, MediaBridge } from '../../src/programs/media/types.js';
import { lockPdf } from '../../src/programs/viewer/pdf/lock.js';
import { chapterAt, outlineOf, pageOf } from '../../src/programs/viewer/pdf/outline.js';
import { parsePdf } from '../../src/programs/viewer/pdf/parser.js';
import { createBlankPdfPage, writePdf } from '../../src/programs/viewer/pdf/writer.js';
import { ViewerSession } from '../../src/programs/viewer/session.js';
import { movePageIn } from '../../src/programs/viewer/session-state.js';
import { placeFor } from '../../src/programs/viewer/sidebar/pages.js';

const latin = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0));

/** Three pages with contents: by the page, by a name, by an old name, and to nowhere. */
const book = latin(`%PDF-1.7
1 0 obj <</Type/Catalog/Pages 2 0 R/Outlines 10 0 R/Names<</Dests 20 0 R>>/Dests<</old[5 0 R/Fit]>>>> endobj
2 0 obj <</Type/Pages/Kids[3 0 R 4 0 R 5 0 R]/Count 3/MediaBox[0 0 200 300]>> endobj
3 0 obj <</Type/Page/Parent 2 0 R>> endobj
4 0 obj <</Type/Page/Parent 2 0 R>> endobj
5 0 obj <</Type/Page/Parent 2 0 R>> endobj
10 0 obj <</Type/Outlines/First 11 0 R/Last 14 0 R/Count 5>> endobj
11 0 obj <</Title(One)/Dest[3 0 R/XYZ 0 300 0]/Next 12 0 R/First 13 0 R/Last 13 0 R/Count 1>> endobj
13 0 obj <</Title(Inside)/A<</S/GoTo/D(named)>>>> endobj
12 0 obj <</Title(Three)/Dest/old/Next 14 0 R>> endobj
14 0 obj <</Title(Site)/A<</S/URI/URI(https://example.com)>>/Next 11 0 R>> endobj
20 0 obj <</Kids[21 0 R]>> endobj
21 0 obj <</Limits[(named)(named)]/Names[(named)<</D[4 0 R/Fit]>>]>> endobj
trailer <</Root 1 0 R>>
%%EOF`);

describe('the contents of a document', () => {
  it('lead to its pages in every way that a PDF says it, and end though they go in a circle', async () => {
    const pdf = await parsePdf(book);
    if (!pdf.file) throw new Error('It has no file.');
    const chapters = outlineOf(pdf.file);
    expect(chapters.map(({ title, open }) => [title, open])).toEqual([
      ['One', true],
      ['Three', false],
      ['Site', false],
    ]);
    const [one, three, site] = chapters;
    const [inside] = one?.children ?? [];
    if (!one || !three || !site || !inside) throw new Error('A chapter is missing.');
    expect([one, inside, three, site].map((chapter) => pageOf(chapter, pdf))).toEqual([
      0, 1, 2, -1,
    ]);
    expect(chapterAt(chapters, pdf, 1)?.title).toBe('Inside');
    // They follow the pages when these are put in another order.
    const moved = movePageIn(pdf, 0, 2)?.pdf;
    if (!moved) throw new Error('It did not move.');
    expect([one, inside, three].map((chapter) => pageOf(chapter, moved))).toEqual([2, 0, 1]);
  });
});

async function opened(imported: readonly ImportedFile[]) {
  const pages = ['a', 'b'].map((id) => createBlankPdfPage(id, 200, 300));
  const file = writePdf({ title: '', author: '', subject: '', pages });
  const saved: { bytes: Uint8Array } = { bytes: file };
  const bridge: MediaBridge = {
    read: async () => file,
    write: async (_, bytes) => {
      saved.bytes = bytes;
    },
    list: async () => [],
    importLocal: async () => imported,
  };
  const session = new ViewerSession(bridge);
  await session.openById('a.pdf');
  return { session, saved };
}

describe('pages of other files', () => {
  it('come behind the page that is shown, and a picture is as wide as it at most', async () => {
    const photo = encodePng(new Uint8Array(800 * 4 * 4).fill(200), 800, 4);
    const { session, saved } = await opened([
      { name: 'book.pdf', bytes: book },
      { name: 'wide.png', bytes: photo },
    ]);
    await session.insertFromFiles();
    expect(session.state().pdf?.pages).toHaveLength(6);
    expect(new Set(session.state().pdf?.pages.map(({ id }) => id)).size).toBe(6);
    expect(await session.save()).toBe(true);
    const again = await parsePdf(saved.bytes);
    expect(again.pages.map(({ width, height }) => [width, height])).toEqual([
      [200, 300],
      [200, 300],
      [200, 1],
      [200, 300],
      [200, 300],
      [200, 300],
    ]);
    session.undo();
    session.undo();
    expect(session.state().pdf?.pages).toHaveLength(2);
  });

  it('stay out when their document is protected, and the person is told', async () => {
    const { session } = await opened([{ name: 'b.pdf', bytes: await lockPdf(book, 'one') }]);
    await session.insertFromFiles();
    expect(session.state().pdf?.pages).toHaveLength(2);
    expect(session.state().notice?.text).toContain('protected with a password');
  });
});

describe('a page that is pulled to another place', () => {
  it('goes there once it is past the middle of the pages between', () => {
    const heights = [100, 100, 200, 100];
    expect([0, 49, 51, 160, 210, 900].map((by) => placeFor(heights, 0, by))).toEqual([
      0, 0, 1, 1, 2, 3,
    ]);
    expect([-60, -160, -999].map((by) => placeFor(heights, 2, by))).toEqual([1, 0, 0]);
  });
});
