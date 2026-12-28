/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { sampleUnder, sheetOf } from '../../src/lock/glyphs.js';

const surface = { width: 1000, height: 500 };
const place = { width: 200, height: 100, surface, left: 400, top: 50 };

it('takes the part of a covering picture that lies under the digits', () => {
  // Twice as wide as the surface needs: the sides of the picture are cut off.
  const wide = sampleUnder({ width: 4000, height: 1000 }, place, 'fill', 0);
  expect(wide).toEqual({ x: 1800, y: 100, width: 400, height: 200 });
  const stretched = sampleUnder({ width: 4000, height: 1000 }, place, 'stretch', 0);
  expect(stretched).toEqual({ x: 1600, y: 100, width: 800, height: 200 });
});
it('looks nearer through a lens, around the same middle', () => {
  const plain = sampleUnder({ width: 1000, height: 500 }, place, 'fill', 0);
  const near = sampleUnder({ width: 1000, height: 500 }, place, 'fill', 0.2);
  expect(near.width).toBeCloseTo(plain.width * 0.8);
  expect(near.x + near.width / 2).toBeCloseTo(plain.x + plain.width / 2);
  expect(near.y + near.height / 2).toBeCloseTo(plain.y + plain.height / 2);
});
it('lays a thicker sheet where there is no picture behind the glass', () => {
  expect(sheetOf('Clear', 0.8, false)).toBeGreaterThan(sheetOf('Clear', 0.8, true));
  expect(sheetOf('Solid', 1, false)).toBe(1);
});
