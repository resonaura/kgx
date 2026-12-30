/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  circlePath,
  linePath,
  rectPath,
  type IconLayer,
  type IconPaint,
  type LayeredIcon,
} from '@kgx/icons';

const GROUND = { light: ['#ffffff', '#e9e9ec'], dark: ['#36373c', '#151517'] } as const;

const GREEN: IconPaint = ['#5ae06b', '#2cc24a'];
const YELLOW: IconPaint = ['#ffdc3c', '#ffc400'];
const ORANGE: IconPaint = ['#ffb340', '#ff8d1a'];
const RED: IconPaint = ['#ff7a6e', '#ff4a3f'];
const GRAY: IconPaint = ['#b9bcc2', '#8f9298'];
const PINK: IconPaint = ['#ff6fae', '#ff3b86'];
const PURPLE: IconPaint = ['#c08bff', '#9c56ec'];
const BLUE: IconPaint = ['#52bbff', '#1593ff'];
const TEAL: IconPaint = ['#56e2cf', '#22c4b0'];

/** Rows of small programs: each has its colour, and all are one glass in the clear looks. */
const tiles = (
  rows: readonly (readonly IconPaint[])[],
  {
    x,
    y,
    size,
    step,
    down,
    round,
  }: Readonly<Record<'x' | 'y' | 'size' | 'step' | 'down' | 'round', number>>,
): readonly IconLayer[] =>
  rows.flatMap((row, line) =>
    row.map((light, column) => ({
      path: rectPath(x + column * step, y + line * down, size, size, round),
      light,
      tintable: [0.96 - line * 0.12, 0.8 - line * 0.12] as const,
    })),
  );

/** A field for the search over two rows of programs: what the panel of all programs looks like. */
export const apps: LayeredIcon = {
  ground: GROUND,
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.22 },
      translucency: 0.2,
      layers: [
        {
          path: rectPath(228, 250, 568, 158, 79),
          light: ['#bcbec4', '#cfd1d6'],
          dark: ['#6b6d74', '#54565d'],
          tintable: [0.42, 0.34],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.12 },
      layers: [
        {
          path: circlePath(312, 322, 41) + circlePath(312, 322, 26),
          evenOdd: true,
          light: '#ffffff',
          tintable: 1,
        },
        { path: linePath([342, 352], [368, 378], 16), light: '#ffffff', tintable: 1 },
      ],
    },
    {
      shadow: { kind: 'chromatic', opacity: 0.55 },
      translucency: 0.12,
      layers: tiles(
        [
          [BLUE, GREEN, PINK],
          [ORANGE, PURPLE, GRAY],
        ],
        { x: 240, y: 464, size: 144, step: 200, down: 188, round: 40 },
      ),
    },
  ],
};

/** Nine programs, for the view that takes the whole screen. */
export const launchpad: LayeredIcon = {
  ground: GROUND,
  groups: [
    {
      shadow: { kind: 'chromatic', opacity: 0.7 },
      translucency: 0.12,
      layers: tiles(
        [
          [GREEN, YELLOW, ORANGE],
          [RED, GRAY, PINK],
          [PURPLE, BLUE, TEAL],
        ],
        { x: 222, y: 222, size: 152, step: 214, down: 214, round: 42 },
      ),
    },
  ],
};
