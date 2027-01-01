/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { boxOf } from '../src/stage/stage.js';

describe('the box around places', () => {
  it('has its middle in the middle of the flat map', () => {
    const { center, across, down } = boxOf([
      [-10, 0],
      [30, 60],
      [0, 20],
    ]);
    expect(center[0]).toBeCloseTo(10, 6);
    // The north is stretched, so the middle lies above that of the degrees.
    expect(center[1]).toBeGreaterThan(30);
    expect(across).toBeCloseTo(40 / 360, 9);
    expect(down).toBeGreaterThan(60 / 360);
  });

  it('is a point for one place', () => {
    const { center, across, down } = boxOf([[13.4, 52.5]]);
    expect(center[0]).toBeCloseTo(13.4, 6);
    expect(center[1]).toBeCloseTo(52.5, 6);
    expect([across, down]).toEqual([0, 0]);
  });
});

import { MapRotation } from '../src/stage/rotation.js';

it('spends the rotation threshold once per pinch without a jump', () => {
  const rotation = new MapRotation();
  for (const by of [3, -3, 4, 3]) expect(rotation.move(by)).toBe(0);
  expect(rotation.move(1)).toBeCloseTo(0.7);
  expect(rotation.move(-2)).toBeCloseTo(-1.4);
  rotation.reset();
  expect(rotation.move(-8)).toBeCloseTo(-0.7);
});
