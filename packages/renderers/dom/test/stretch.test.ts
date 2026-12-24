/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import {
  coarseFilterSize,
  populateSvgFilterElement,
  stretchSvgFilterElement,
} from '../src/shader/svg-filter.js';

it('compiles few sizes for an element that grows, each near to the true one', () => {
  const sizes = new Set<number>();
  for (let size = 740; size <= 860; size += 1) {
    const coarse = coarseFilterSize(size);
    expect(Math.abs(coarse - size) / size).toBeLessThanOrEqual(1 / 30);
    sizes.add(coarse);
  }
  expect(sizes.size).toBeLessThanOrEqual(5);
  // A lens that is small shows every point, and is cheap to compile.
  for (let size = 2; size < 32; size += 1) expect(coarseFilterSize(size)).toBe(size);
});

it('stretches the pictures of a filter and leaves the other steps alone', () => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
  const spec = { key: 'k', width: 800, height: 70, scale: 8, dispGUrl: 'data:,g' };
  populateSvgFilterElement(document, element, 'f', { ...spec, colorMatrix: '1 0 0' });
  stretchSvgFilterElement(element, 807, 72);
  const sized = [element, ...element.children].filter((el) => el.hasAttribute('width'));
  expect(sized.map(({ tagName }) => tagName)).toEqual(['filter', 'feImage']);
  for (const el of sized) {
    expect([el.getAttribute('width'), el.getAttribute('height')]).toEqual(['807', '72']);
  }
});
