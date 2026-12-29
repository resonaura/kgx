/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { hitTestMarkup } from '../../src/programs/viewer/markup/draw.js';
import { commentsOf } from '../../src/programs/viewer/pdf/comments.js';
import { getField, isDict, type PdfValue } from '../../src/programs/viewer/pdf/objects.js';
import { parsePdf } from '../../src/programs/viewer/pdf/parser.js';
import type { PdfTextSpan } from '../../src/programs/viewer/pdf/types.js';
import { createBlankPdfPage, writePdf } from '../../src/programs/viewer/pdf/writer.js';
import {
  lineAt,
  piecesOf,
  placeAt,
  quadsOf,
  rangeOf,
  sayRange,
  toPaper,
  toSeen,
  wordAt,
} from '../../src/programs/viewer/select/words.js';
import { ViewerSession } from '../../src/programs/viewer/session.js';

const span = (text: string, x: number, y: number): PdfTextSpan => ({
  text,
  x,
  y,
  width: text.length * 10,
  height: 12,
  fontSize: 10,
});
const LINES = [span('One two', 10, 10), span('three', 90, 10), span('Below them', 10, 30)];

describe('the words of a page', () => {
  it('are found by a place, with their word and their line', () => {
    const found = placeAt(LINES, { x: 62, y: 15 });
    expect(found).toEqual({ place: { span: 0, char: 5 }, away: 0 });
    if (!found) return;
    expect(sayRange(LINES, wordAt(LINES, found.place))).toBe('two');
    expect(sayRange(LINES, lineAt(LINES, found.place))).toBe('One two three');
    // Beside a line it is the end of the line, however near the next one is.
    expect(placeAt(LINES, { x: 400, y: 34 })?.place).toEqual({ span: 2, char: 10 });
  });

  it('are read in order, whichever end the pull began at', () => {
    const range = rangeOf({ span: 2, char: 5 }, { span: 0, char: 4 });
    expect(sayRange(LINES, range)).toBe('two three\nBelow');
    expect(piecesOf(LINES, range).map(({ x, width }) => [x, Math.round(width)])).toEqual([
      [50, 30],
      [90, 50],
      [10, 50],
    ]);
  });

  it('stay under the pointer on a page that is turned', () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const page = { width: 200, height: 300, rotation };
      const back = toPaper(page, toSeen(page, { x: 30, y: 70 }));
      expect([Math.round(back.x), Math.round(back.y)]).toEqual([30, 70]);
    }
    const [quad] = quadsOf({ width: 200, height: 100, rotation: 90 }, [span('ab', 0, 0)], {
      from: { span: 0, char: 0 },
      to: { span: 0, char: 2 },
    });
    // The first letter is at the upper right corner, and the line goes down.
    expect(quad?.[0]).toEqual({ x: 1, y: 0 });
    expect(quad?.[1]?.y).toBeCloseTo(0.1);
  });
});

async function opened() {
  const page = {
    ...createBlankPdfPage('a', 200, 300),
    stream: 'BT /F1 12 Tf 20 250 Td (Hello brave world) Tj ET',
  };
  const file = writePdf({ title: '', author: '', subject: '', pages: [page] });
  const session = new ViewerSession({ read: async () => file, list: async () => [] });
  await session.openById('a.pdf');
  await session.readPage();
  return session;
}

describe('marks on words', () => {
  it('are made of the chosen words, change with them held, and can be undone', async () => {
    const session = await opened();
    session.allWords();
    expect(session.chosenWords()).toBe('Hello brave world');
    session.markWords('highlight', '#8fe38a');
    const [mark] = session.activeMarkup();
    expect(mark).toMatchObject({ kind: 'mark', style: 'highlight', color: '#8fe38a' });
    expect(session.state().words).toBeNull();
    if (mark?.kind !== 'mark') return;
    const [corner] = mark.quads[0] ?? [];
    expect(corner && hitTestMarkup([mark], corner.x + 0.01, corner.y + 0.01)).toBe(mark);
    expect(hitTestMarkup([mark], 0.5, 0.9)).toBeNull();
    session.set({ selectedMarkupId: mark.id });
    session.markWords('underline');
    expect(session.activeMarkup()).toMatchObject([{ id: mark.id, style: 'underline' }]);
    session.undo();
    session.undo();
    expect(session.activeMarkup()).toEqual([]);
  });

  it('are made at once while marking is on', async () => {
    const session = await opened();
    session.toggleMarking();
    expect(session.state().marking).toBe(true);
    session.allWords();
    session.endWords();
    expect(session.activeMarkup()).toHaveLength(1);
  });

  it('keep what is written about them, for other programs too, and only once', async () => {
    const session = await opened();
    session.allWords();
    session.markWords('strike');
    const id = session.activeMarkup()[0]?.id ?? '';
    session.writeNote(id, 'Почему?');
    const { pdf } = session.state();
    if (!pdf) throw new Error('It is not open.');
    const notes = (one: PdfValue | undefined): number => (Array.isArray(one) ? one.length : 0);
    const written = writePdf(pdf);
    expect(new TextDecoder('latin1').decode(written)).toContain('/StrikeOut');
    const again = await parsePdf(written);
    const [page] = again.pages;
    expect(page?.markup).toMatchObject([{ kind: 'mark', note: 'Почему?', style: 'strike' }]);
    // The comment is made of the mark each time, so the page is read without it.
    expect(page?.source && notes(getField(page.source.dict, 'Annots'))).toBe(0);
    if (!page) return;
    const [comment] = commentsOf(page, { kind: 'ref', ref: 1, gen: 0 });
    if (!isDict(comment)) throw new Error('There is no comment.');
    const quads = getField(comment, 'QuadPoints');
    expect(Array.isArray(quads) && quads.length).toBe(8);
    const twice = new TextDecoder('latin1').decode(writePdf(again));
    expect(twice.split('/StrikeOut')).toHaveLength(2);
  });
});
