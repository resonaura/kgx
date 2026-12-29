/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { gradeImagePixels } from '../../src/programs/viewer/grade/grade.js';
import { curveAt } from '../../src/programs/viewer/grade/tones.js';
import { DEFAULT_PHOTO_EDIT, isPhotoEdited } from '../../src/programs/viewer/presets.js';
import { snapToEdges } from '../../src/programs/viewer/select/edges.js';
import {
  erase,
  floodMask,
  inverted,
  isMaskEmpty,
  joined,
  maskOf,
} from '../../src/programs/viewer/select/mask.js';
import { frameOf, outlineOf } from '../../src/programs/viewer/select/outline.js';
import { placeInSource } from '../../src/programs/viewer/select/place.js';
import type { PhotoEditState } from '../../src/programs/viewer/types.js';

const SIZE = 40;
/** A red disc on white. */
function disc(radius = 12): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255);
  for (let at = 0; at < SIZE * SIZE; at += 1) {
    const inside = Math.hypot((at % SIZE) - 20, Math.floor(at / SIZE) - 20) < radius;
    if (inside) pixels.set([200, 20, 20], at * 4);
  }
  return pixels;
}
const picture = { width: SIZE, height: SIZE, pixels: disc() };
const valueAt = (data: ArrayLike<number>, x: number, y: number): number => data[y * SIZE + x] ?? -1;
const graded = (color: readonly number[], patch: Partial<PhotoEditState>): readonly number[] => [
  ...gradeImagePixels(Uint8ClampedArray.from([...color, 255]), 1, 1, {
    ...DEFAULT_PHOTO_EDIT,
    ...patch,
  }).pixels.subarray(0, 3),
];

describe('what is chosen of a picture', () => {
  it('fills a line of points, with a hole where the line crosses itself', () => {
    const mask = maskOf(
      [
        { x: 0.25, y: 0.25 },
        { x: 0.75, y: 0.25 },
        { x: 0.75, y: 0.75 },
        { x: 0.25, y: 0.75 },
      ],
      SIZE,
      SIZE,
    );
    expect(mask.data.filter((value) => value === 255)).toHaveLength(400);
    expect(frameOf(mask)).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
    expect(outlineOf(mask)).toHaveLength(4);
  });

  it('takes the ground around a thing, and not the thing', () => {
    const mask = floodMask(picture, { x: 0.02, y: 0.02 }, 0.1);
    expect(valueAt(mask.data, 39, 39)).toBe(255);
    expect(valueAt(mask.data, 20, 20)).toBe(0);
    expect(valueAt(inverted(mask).data, 20, 20)).toBe(255);
    expect(isMaskEmpty(joined(mask, inverted(mask)))).toBe(false);
  });

  it('takes more of the picture with a longer pull', () => {
    const all = floodMask(picture, { x: 0.02, y: 0.02 }, 1);
    expect(valueAt(all.data, 20, 20)).toBe(255);
  });

  it('erases at the size that the picture is saved in, and not only at that of the screen', () => {
    const mask = floodMask(picture, { x: 0.02, y: 0.02 }, 0.1);
    const large = new Uint8ClampedArray(80 * 80 * 4).fill(255);
    erase(large, 80, 80, mask);
    expect(large[3]).toBe(0);
    expect(large[(40 * 80 + 40) * 4 + 3]).toBe(255);
  });

  it('pulls a line that was drawn loosely onto the edge of the thing', () => {
    const loose = Array.from({ length: 40 }, (_, index) => {
      const angle = (index / 40) * Math.PI * 2;
      const wide = 15 + Math.sin(index * 1.7);
      return { x: (20 + Math.cos(angle) * wide) / SIZE, y: (20 + Math.sin(angle) * wide) / SIZE };
    });
    const away = (points: readonly { x: number; y: number }[]): number =>
      points.reduce(
        (sum, { x, y }) => sum + Math.abs(Math.hypot(x * SIZE - 20, y * SIZE - 20) - 12),
        0,
      ) / points.length;
    expect(away(loose)).toBeGreaterThan(2.5);
    expect(away(snapToEdges(loose, picture))).toBeLessThan(1.2);
  });

  it('finds the same place of a picture that is turned, mirrored and cut', () => {
    const plain = DEFAULT_PHOTO_EDIT.transform;
    const size = { width: 200, height: 100 };
    const at = (patch: Partial<typeof plain>, x: number, y: number) =>
      placeInSource(size, { ...plain, ...patch })({ x, y });
    expect(at({}, 0.2, 0.7)).toEqual({ x: 0.2, y: 0.7 });
    const turned = at({ rotation: 90 }, 1, 0);
    expect(turned.x).toBeCloseTo(0);
    expect(turned.y).toBeCloseTo(0);
    expect(at({ flipH: true }, 0.2, 0.7).x).toBeCloseTo(0.8);
    expect(at({ crop: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 } }, 0, 0)).toEqual({
      x: 0.5,
      y: 0.5,
    });
    expect(at({ straighten: 12 }, 0.5, 0.5).x).toBeCloseTo(0.5);
  });
});

describe('the tones of a picture', () => {
  it('leaves a picture as it is without a change', () => {
    expect(graded([12, 130, 240], {})).toEqual([12, 130, 240]);
    expect(isPhotoEdited(DEFAULT_PHOTO_EDIT)).toBe(false);
  });

  it('spreads what lies between the levels', () => {
    const levels = { black: 50, middle: 1, white: 200 };
    expect(graded([50, 125, 200], { levels })).toEqual([0, 128, 255]);
    expect(isPhotoEdited({ ...DEFAULT_PHOTO_EDIT, levels })).toBe(true);
  });

  it('follows a curve through its points without turning back', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 0.3, y: 0.6 },
      { x: 0.7, y: 0.65 },
      { x: 1, y: 1 },
    ];
    expect(curveAt(points, 0.3)).toBeCloseTo(0.6);
    const heights = Array.from({ length: 101 }, (_, index) => curveAt(points, index / 100));
    expect(heights.every((value, index) => value >= (heights[index - 1] ?? 0) - 1e-9)).toBe(true);
  });

  it('changes one colour and leaves its opposite alone', () => {
    const selective = [{ hue: 0, range: 40, turn: 0, saturation: -100, brightness: 0 }];
    const [r, g, b] = graded([220, 40, 40], { selective });
    expect(Math.max(r ?? 0, g ?? 0, b ?? 0) - Math.min(r ?? 0, g ?? 0, b ?? 0)).toBeLessThan(3);
    expect(graded([40, 220, 220], { selective })).toEqual([40, 220, 220]);
  });

  it('takes all colours away, and gives old paper', () => {
    const { adjustments } = DEFAULT_PHOTO_EDIT;
    const [r, g, b] = graded([220, 40, 40], { adjustments: { ...adjustments, monochrome: 100 } });
    expect([g, b]).toEqual([r, r]);
    const old = graded([120, 120, 120], { adjustments: { ...adjustments, sepia: 100 } });
    expect(old[0]).toBeGreaterThan((old[2] ?? 0) + 20);
  });
});
