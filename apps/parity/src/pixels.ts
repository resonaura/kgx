/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** A channel may differ by this much before the eye sees it: rounding of colours and of blur. */
const VISIBLE = 32;

export interface Picture {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

const delta = (a: Picture, i: number, b: Picture, j: number): number =>
  Math.max(
    Math.abs((a.data[i] ?? 0) - (b.data[j] ?? 0)),
    Math.abs((a.data[i + 1] ?? 0) - (b.data[j + 1] ?? 0)),
    Math.abs((a.data[i + 2] ?? 0) - (b.data[j + 2] ?? 0)),
  );

/** Whether a pixel is in the other picture, at its place or one device pixel beside it. */
function present(a: Picture, x: number, y: number, b: Picture): boolean {
  const i = (y * a.width + x) * 4;
  for (let row = Math.max(0, y - 1); row <= Math.min(b.height - 1, y + 1); row++)
    for (let column = Math.max(0, x - 1); column <= Math.min(b.width - 1, x + 1); column++)
      if (delta(a, i, b, (row * b.width + column) * 4) <= VISIBLE) return true;
  return false;
}

export interface PixelDifference {
  /** Visibly different pixels as a part of the picture, from 0 to 1. */
  readonly ratio: number;
  readonly picture: Picture;
}

/**
 * Compares two pictures from their top left corner. A pixel is different when neither its place
 * nor a neighbour of it holds a similar colour, so antialiasing does not count and a line that
 * moved does. What only one picture has counts in full.
 */
export function comparePixels(expected: Picture, actual: Picture): PixelDifference {
  const width = Math.max(expected.width, actual.width);
  const height = Math.max(expected.height, actual.height);
  const data = new Uint8ClampedArray(width * height * 4);
  let different = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inExpected = x < expected.width && y < expected.height;
      const inActual = x < actual.width && y < actual.height;
      const same =
        inExpected &&
        inActual &&
        present(expected, x, y, actual) &&
        present(actual, x, y, expected);
      const at = (y * width + x) * 4;
      if (same) {
        const from = (y * expected.width + x) * 4;
        for (let channel = 0; channel < 3; channel++)
          data[at + channel] = (expected.data[from + channel] ?? 0) * 0.25;
      } else {
        different++;
        data[at] = 255;
      }
      data[at + 3] = 255;
    }
  }
  return {
    ratio: width * height === 0 ? 0 : different / (width * height),
    picture: { width, height, data },
  };
}
