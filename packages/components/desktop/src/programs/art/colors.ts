/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  around,
  circlePath,
  hue,
  linePath,
  rectPath,
  ringPath,
  type IconHue,
  type LayeredIcon,
} from '@kgx/icons';
import { GRAPHITE, PAPER, plate } from './ground.js';

/** The tools for colours, and the glass to read with. */

const CENTER = [512, 548] as const;
const disc = (at: number): string => circlePath(...around(CENTER, 152, at), 226);

export const colorsync: LayeredIcon = {
  ground: GRAPHITE,
  groups: [
    {
      layers: (
        [
          ['red', 0],
          ['green', 120],
          ['blue', 240],
        ] as const
      ).map(([name, at]) => ({
        path: disc(at),
        light: hue(name),
        tintable: [0.5, 0.36] as const,
      })),
    },
    {
      // Light adds up where two lie on each other, and is white where all do.
      specular: false,
      layers: (
        [
          ['yellow', 0, 120],
          ['cyan', 120, 240],
          ['magenta', 240, 0],
        ] as const
      ).map(([name, a, b]) => ({
        path: disc(a),
        within: disc(b),
        light: hue(name, 0.06),
        tintable: 0.74,
      })),
    },
    {
      specular: false,
      layers: [
        {
          path: circlePath(...CENTER, 226),
          glow: [...CENTER, 170],
          fade: 0,
          light: hue('paper'),
          tintable: 1,
        },
      ],
    },
  ],
};

const CELLS: readonly (readonly IconHue[])[] = [
  ['violet', 'magenta', 'coral'],
  ['blue', 'red', 'orange'],
  ['mint', 'citrus', 'yellow'],
];
const SIZE = 206;
const FIRST = 512 - 1.5 * SIZE;

export const meter: LayeredIcon = {
  ground: PAPER,
  groups: [
    {
      layers: CELLS.flatMap((row, y) =>
        row.map((name, x) => ({
          path: rectPath(FIRST + x * SIZE + 7, FIRST + y * SIZE + 7, SIZE - 14, SIZE - 14, 48),
          light: hue(name, 0.12),
          dark: hue(name),
          tintable: 0.3 + 0.07 * ((x * 2 + y * 3) % 5),
        })),
      ),
    },
    {
      shadow: { kind: 'neutral', opacity: 0.5 },
      glass: { zoom: 1.24, rimZoom: 0.94, bevel: 60, dispersion: 0.4 },
      layers: [
        {
          path: circlePath(512, 512, 196),
          middle: [512, 512],
          light: hue('paper'),
          tintable: [0.6, 0.4],
          opacity: 0.1,
        },
      ],
    },
    {
      layers: [
        {
          path: ringPath(512, 512, 200, 30),
          run: [370, 370, 650, 650],
          light: [hue('graphite', -0.5), hue('graphite', -0.76)],
          dark: [hue('paper'), hue('graphite', 0.6)],
          tintable: [1, 0.88],
        },
      ],
    },
  ],
};

const GLASS = [448, 448] as const;

export const magnifier: LayeredIcon = {
  ground: plate([hue('yellow', 0.12), hue('orange', 0.08)]),
  groups: [
    {
      specular: false,
      layers: [
        {
          path:
            rectPath(150, 322, 724, 44, 22) +
            rectPath(150, 426, 724, 44, 22) +
            rectPath(150, 530, 560, 44, 22),
          light: hue('paper'),
          dark: hue('yellow'),
          tintable: 0.6,
          opacity: 0.5,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.34 },
      layers: [
        {
          path: linePath([650, 650], [806, 806], 76),
          light: hue('paper'),
          tintable: 1,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.34 },
      glass: { zoom: 1.9, rimZoom: 0.96, bevel: 170, dispersion: 0.3 },
      layers: [
        {
          path: circlePath(...GLASS, 262),
          middle: GLASS,
          light: hue('paper'),
          tintable: [0.4, 0.2],
          opacity: 0.16,
        },
      ],
    },
    {
      layers: [{ path: ringPath(...GLASS, 270, 50), light: hue('paper'), tintable: 1 }],
    },
  ],
};
