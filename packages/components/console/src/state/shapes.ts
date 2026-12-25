/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** A part of a cell from its left and top corner, all from 0 to 1; `alpha` for shades. */
export interface Shape {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly alpha?: number;
  /** Lines are as thick as this many strokes, whatever the size of the cell is. */
  readonly stroke?: number;
}

const rect = (x: number, y: number, width: number, height: number, alpha?: number): Shape => ({
  x,
  y,
  width,
  height,
  ...(alpha === undefined ? {} : { alpha }),
});

const SHAPES = new Map<string, readonly Shape[]>();

// Lines, by the arms that go up, right, down and left from the middle: 1 thin, 2 thick.
const LINES =
  '─0101 ━0202 │1010 ┃2020 ┌0110 ┏0220 ┐0011 ┓0022 └1100 ┗2200 ┘1001 ┛2002 ├1110 ┣2220 ┤1011 ┫2022 ┬0111 ┳0222 ┴1101 ┻2202 ┼1111 ╋2222 ╴0001 ╵1000 ╶0100 ╷0010 ╸0002 ╹2000 ╺0200 ╻0020';
for (const entry of LINES.split(' ')) {
  const [letter = '', up, right, down, left] = entry;
  const shapes: Shape[] = [];
  const along = Math.max(Number(left), Number(right));
  const upright = Math.max(Number(up), Number(down));
  if (along > 0) {
    const from = left === '0' ? 0.5 : 0;
    shapes.push({
      x: from,
      y: 0.5,
      width: (right === '0' ? 0.5 : 1) - from,
      height: 0,
      stroke: along,
    });
  }
  if (upright > 0) {
    const from = up === '0' ? 0.5 : 0;
    shapes.push({
      x: 0.5,
      y: from,
      width: 0,
      height: (down === '0' ? 0.5 : 1) - from,
      stroke: upright,
    });
  }
  SHAPES.set(letter, shapes);
}

// Blocks that fill a part of the cell.
for (let step = 1; step <= 8; step += 1) {
  SHAPES.set(String.fromCharCode(0x2580 + step), [rect(0, 1 - step / 8, 1, step / 8)]);
  if (step < 8) SHAPES.set(String.fromCharCode(0x2590 - step), [rect(0, 0, step / 8, 1)]);
}
SHAPES.set('▀', [rect(0, 0, 1, 0.5)]);
SHAPES.set('▐', [rect(0.5, 0, 0.5, 1)]);
SHAPES.set('▔', [rect(0, 0, 1, 1 / 8)]);
SHAPES.set('▕', [rect(7 / 8, 0, 1 / 8, 1)]);
SHAPES.set('░', [rect(0, 0, 1, 1, 0.25)]);
SHAPES.set('▒', [rect(0, 0, 1, 1, 0.5)]);
SHAPES.set('▓', [rect(0, 0, 1, 1, 0.75)]);
// Quarters: 1 upper left, 2 upper right, 4 lower left, 8 lower right.
[4, 8, 1, 13, 9, 7, 11, 2, 6, 14].forEach((quarters, index) => {
  SHAPES.set(
    String.fromCharCode(0x2596 + index),
    [0, 1, 2, 3]
      .filter((bit) => (quarters & (1 << bit)) > 0)
      .map((bit) => rect((bit % 2) / 2, bit < 2 ? 0 : 0.5, 0.5, 0.5)),
  );
});

/** Whether a sign is drawn, so that it meets the next cell without a gap in every font. */
export const isShape = (text: string): boolean => SHAPES.has(text);

/** The parts of a run of one sign over `count` cells, in cells. */
export function shapesOf(text: string): readonly Shape[] {
  const count = [...text].length;
  const shapes = SHAPES.get(text[0] ?? '') ?? [];
  return shapes.flatMap((shape) =>
    shape.width === 1
      ? [{ ...shape, width: count }]
      : Array.from({ length: count }, (_, index) => ({ ...shape, x: shape.x + index })),
  );
}
