/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Straight RGBA of an icon drawn by arithmetic, so that no artwork of anybody is in the repository. */
export interface Source {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

type Color = readonly [number, number, number, number];
const clear: Color = [0, 0, 0, 0];

function paint(
  name: string,
  width: number,
  height: number,
  at: (x: number, y: number) => Color,
): Source {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) rgba.set(at(x, y).map(Math.round), (x + y * width) * 4);
  }
  return { name, width, height, rgba };
}

/** Distance to a rounded square around the middle, negative inside. */
function rounded(x: number, y: number, size: number, side: number, radius: number): number {
  const dx = Math.abs(x + 0.5 - size / 2) - (side / 2 - radius);
  const dy = Math.abs(y + 0.5 - size / 2) - (side / 2 - radius);
  const outside = Math.sqrt(Math.max(0, dx) ** 2 + Math.max(0, dy) ** 2);
  return outside + Math.min(0, Math.max(dx, dy)) - radius;
}

const inDisc = (x: number, y: number, cx: number, cy: number, r: number): boolean =>
  (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r;

export const SOURCES: readonly Source[] = [
  paint('opaque-square', 96, 96, (x, y) =>
    inDisc(x, y, 48, 48, 27) ? [250, 250, 255, 255] : [20, 120, 235, 255],
  ),
  paint('free-disc', 96, 96, (x, y) => (inDisc(x, y, 48, 48, 27) ? [40, 80, 160, 255] : clear)),
  paint('rounded-tile', 128, 128, (x, y) => {
    const distance = rounded(x, y, 128, 104, 24);
    if (distance > 0.5) {
      return distance < 5 && y > 64 ? [0, 0, 0, ((5 - distance) / 5) * 70] : clear;
    }
    const cover = Math.min(1, 0.5 - distance) * 255;
    return inDisc(x, y, 64, 60, 22) ? [255, 196, 40, cover] : [24, 26, 34, cover];
  }),
  paint('gradient-tile', 128, 128, (x, y) => {
    if (rounded(x, y, 128, 116, 28) > 0) return clear;
    const bar = Math.abs(x - 64) < 34 && Math.abs(y - 64) % 18 < 7 && Math.abs(y - 64) < 34;
    return bar ? [255, 255, 255, 255] : [255 - y, 60 + y * 0.9, 120 + x * 0.8, 255];
  }),
  paint('wide-logo', 160, 64, (x, y) => {
    if (inDisc(x, y, 32, 32, 26)) return [226, 32, 68, 255];
    return x > 70 && x < 150 && y > 20 && y < 44 ? [34, 40, 60, 255] : clear;
  }),
  paint('mosaic', 96, 96, (x, y) => {
    const cell = (Math.floor(x / 12) * 7 + Math.floor(y / 12) * 13) % 8;
    return [30 + cell * 28, 240 - cell * 24, (cell * 61) % 255, 255];
  }),
  paint('translucent', 96, 96, (x, y) =>
    rounded(x, y, 96, 70, 35) < 0 ? [90, 200, 120, 60 + x] : clear,
  ),
  paint('small', 24, 24, (x, y) => (x + y < 24 ? [250, 120, 20, 255] : [20, 30, 90, 255])),
  paint('empty', 32, 32, () => clear),
];
