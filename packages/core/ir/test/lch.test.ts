/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { hueWay, lchToSrgb, srgbToLch } from '../src/index.js';

it('comes back to the same colour', () => {
  for (const color of [
    [255, 56, 60],
    [255, 204, 0],
    [0, 136, 255],
    [128, 128, 128],
    [0, 0, 0],
    [255, 255, 255],
  ] as const)
    expect(lchToSrgb(srgbToLch(color))).toEqual(color);
});

it('gives up what no screen shows, and keeps the lightness and the hue', () => {
  const made = srgbToLch(lchToSrgb({ l: 0.7, c: 0.5, h: 2.5 }));
  expect(made.l).toBeCloseTo(0.7, 1);
  expect(made.h).toBeCloseTo(2.5, 1);
  expect(made.c).toBeLessThan(0.3);
});

it('goes the shorter way around', () => {
  expect(hueWay(3, -3)).toBeCloseTo(2 * Math.PI - 6);
  expect(hueWay(0, 1)).toBeCloseTo(1);
});
