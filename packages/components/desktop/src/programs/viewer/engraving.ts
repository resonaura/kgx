/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { around, circlePath, linePath } from '@kgx/icons';

type Point = readonly [number, number];
interface Letter {
  /** How wide it is, where it is 1 high. */
  readonly width: number;
  /** Lines through points, from the left and from the top. */
  readonly lines: readonly (readonly Point[])[];
}

const oval = (width: number): readonly Point[] =>
  Array.from({ length: 17 }, (_, step) => {
    const angle = (step * Math.PI) / 8;
    return [(width / 2) * (1 + Math.sin(angle)), 0.5 - 0.5 * Math.cos(angle)];
  });

/** The few letters that are cut into a loupe: an icon is made of paths and has no fonts. */
const LETTERS: Readonly<Record<string, Letter>> = {
  V: {
    width: 0.66,
    lines: [
      [
        [0, 0],
        [0.33, 1],
        [0.66, 0],
      ],
    ],
  },
  I: {
    width: 0,
    lines: [
      [
        [0, 0],
        [0, 1],
      ],
    ],
  },
  E: {
    width: 0.46,
    lines: [
      [
        [0.46, 0],
        [0, 0],
        [0, 1],
        [0.46, 1],
      ],
      [
        [0, 0.49],
        [0.42, 0.49],
      ],
    ],
  },
  W: {
    width: 0.94,
    lines: [
      [
        [0, 0],
        [0.24, 1],
        [0.47, 0.06],
        [0.7, 1],
        [0.94, 0],
      ],
    ],
  },
  R: {
    width: 0.52,
    lines: [
      [
        [0, 1],
        [0, 0],
        [0.28, 0],
        [0.42, 0.06],
        [0.49, 0.18],
        [0.49, 0.34],
        [0.42, 0.46],
        [0.28, 0.52],
        [0, 0.52],
      ],
      [
        [0.28, 0.52],
        [0.52, 1],
      ],
    ],
  },
  '1': {
    width: 0.24,
    lines: [
      [
        [0, 0.22],
        [0.24, 0],
        [0.24, 1],
      ],
    ],
  },
  '0': { width: 0.6, lines: [oval(0.6)] },
  X: {
    width: 0.6,
    lines: [
      [
        [0, 0],
        [0.6, 1],
      ],
      [
        [0.6, 0],
        [0, 1],
      ],
    ],
  },
};
const BULLET = 0.36;
const SPACE = 0.34;
const GAP = 0.3;

const widthOf = (letter: string): number =>
  letter === ' ' ? SPACE - GAP : letter === '•' ? BULLET : (LETTERS[letter]?.width ?? 0);

/** Words along the lower side of a circle, their feet away from its middle. */
export function engraving(
  text: string,
  middle: Point,
  { r, height, weight }: { readonly r: number; readonly height: number; readonly weight: number },
): string {
  const letters = [...text];
  const whole = letters.reduce((sum, letter) => sum + widthOf(letter) + GAP, -GAP);
  let left = -whole / 2;
  const to = (x: number, y: number): Point =>
    around(middle, r + (y - 0.5) * height, 180 - ((left + x) * height * 180) / (Math.PI * r));
  return letters
    .map((letter) => {
      const drawn =
        letter === '•'
          ? circlePath(...to(BULLET / 2, 0.5), (BULLET / 2) * height)
          : (LETTERS[letter]?.lines ?? [])
              .flatMap((points) =>
                points.slice(1).map((point, index) => {
                  const from = points[index] ?? point;
                  return linePath(to(...from), to(...point), weight);
                }),
              )
              .join('');
      left += widthOf(letter) + GAP;
      return drawn;
    })
    .join('');
}
