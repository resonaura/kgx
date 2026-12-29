/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { findInk } from '../../src/programs/viewer/markup/ink.js';
import { parsePdf } from '../../src/programs/viewer/pdf/parser.js';
import { createBlankPdfPage, writePdf } from '../../src/programs/viewer/pdf/writer.js';
import { ViewerSession } from '../../src/programs/viewer/session.js';

const [WIDE, HIGH] = [240, 160];

/** Paper that is darker to one side, with what `ink` says on it and a table beside it. */
function sheet(ink: (x: number, y: number) => boolean): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(WIDE * HIGH * 4);
  for (let y = 0; y < HIGH; y += 1)
    for (let x = 0; x < WIDE; x += 1) {
      const paper = 230 - (x / WIDE) * 110;
      const value = x > WIDE - 12 ? 20 : ink(x, y) ? paper * 0.3 : paper;
      pixels.set([value, value, value, 255], (y * WIDE + x) * 4);
    }
  return pixels;
}
/** A ring of ink, and a dot of dust far from it. */
const ring = (x: number, y: number): boolean => {
  const away = Math.hypot((x - 100) / 2, y - 80);
  return (away < 30 && away > 26) || (x === 20 && y === 20);
};

describe('a signature that the camera sees', () => {
  it('is found on paper in a shadow, without the table and the dust', () => {
    const found = findInk(sheet(ring), WIDE, HIGH);
    if (!found) throw new Error('Nothing was found.');
    // The outer side of the ring, and the hole in it.
    expect(found.outlines).toHaveLength(2);
    expect(found.aspect).toBeCloseTo(2, 0);
    const all = found.outlines.flat();
    expect([Math.min(...all.map(({ x }) => x)), Math.max(...all.map(({ y }) => y))]).toEqual([
      0, 1,
    ]);
    expect(all.length).toBeLessThan(120);
  });

  it('is nothing on an empty sheet', () => {
    expect(
      findInk(
        sheet(() => false),
        WIDE,
        HIGH,
      ),
    ).toBeNull();
  });
});

it('signatures stay for the next time, and are filled on paper too', async () => {
  let kept: string | null = null;
  const store = { load: () => kept, save: (text: string) => void (kept = text) };
  const file = writePdf({
    title: '',
    author: '',
    subject: '',
    pages: [createBlankPdfPage('a', 200, 300)],
  });
  const bridge = { read: async () => file, list: async () => [] };
  const found = findInk(sheet(ring), WIDE, HIGH);
  if (!found) throw new Error('Nothing was found.');
  new ViewerSession(bridge, store).addSignature(found.outlines, 'Mine', found.aspect, true);
  const next = new ViewerSession(bridge, store);
  expect(next.state().signatures[0]).toMatchObject({ label: 'Mine', filled: true });
  await next.openById('a.pdf');
  next.stampSignature({ x: 0.5, y: 0.5 }, 200 / 300);
  const { pdf } = next.state();
  if (!pdf) throw new Error('It is not open.');
  const bytes = writePdf(pdf);
  expect(new TextDecoder('latin1').decode(bytes)).toContain('f*');
  expect((await parsePdf(bytes)).pages[0]?.markup).toMatchObject([
    { kind: 'signature', filled: true },
  ]);
  next.dropSignature(next.state().activeSignatureId);
  expect(new ViewerSession(bridge, store).state().signatures.map(({ label }) => label)).toEqual([
    'Handwritten',
  ]);
  kept = '{"broken"';
  expect(new ViewerSession(bridge, store).state().signatures).toHaveLength(1);
});
