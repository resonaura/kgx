/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  circlePath,
  hue,
  mixHex,
  rectPath,
  tracePath,
  type IconHue,
  type IconLayer,
  type LayeredIcon,
} from '@kgx/icons';
import { GRAPHITE } from './ground.js';

/** Icons on graphite that show a line of measurements or of sound. */

type Point = readonly [number, number];

const PRICES: readonly Point[] = [
  [20, 668],
  [170, 606],
  [300, 640],
  [440, 500],
  [548, 508],
  [660, 372],
  [776, 440],
  [890, 372],
  [1004, 250],
];
const CROSS = [660, 372] as const;
/** The same as one soft curve through all of them. */
const COURSE: readonly Point[] = PRICES.slice(1).flatMap((to, index) => {
  const from = PRICES[index] ?? to;
  const [before, after] = [PRICES[index - 1] ?? from, PRICES[index + 2] ?? to];
  return Array.from({ length: 14 }, (_, step): Point => {
    const t = (index === 0 ? step : step + 1) / (index === 0 ? 13 : 14);
    const along = (axis: 0 | 1): number => {
      const [a, b, c, d] = [before[axis], from[axis], to[axis], after[axis]];
      const bend = (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3;
      return (2 * b + (c - a) * t + bend) / 2;
    };
    return [along(0), along(1)];
  });
});

export const stocks: LayeredIcon = {
  ground: GRAPHITE,
  groups: [
    {
      specular: false,
      layers: [
        {
          path: [212, 436, 884].map((x) => rectPath(x - 4, 0, 8, 1024, 0)).join(''),
          light: hue('paper'),
          tintable: 0.6,
          opacity: 0.12,
        },
        {
          path: `M${COURSE.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}V1024H20Z`,
          light: hue('green'),
          tintable: 0.8,
          run: [0, 300, 0, 900],
          fade: 0,
          opacity: 0.34,
        },
        {
          path: rectPath(CROSS[0] - 6, 0, 12, 1024, 0),
          light: hue('paper'),
          tintable: 0.8,
          opacity: 0.5,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path: tracePath(COURSE, 26),
          run: [0, 268, 0, 660],
          light: [hue('green', 0.3), hue('green', 0.02)],
          tintable: [1, 0.86],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.6 },
      glass: { zoom: 1.3, rimZoom: 0.84, bevel: 60, dispersion: 0.4 },
      layers: [
        {
          path: circlePath(...CROSS, 108),
          middle: CROSS,
          light: hue('paper'),
          tintable: [0.6, 0.4],
          opacity: 0.26,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [{ path: circlePath(...CROSS, 48), light: hue('paper'), tintable: 1 }],
    },
  ],
};

const SAID = [30, 74, 46, 150, 296, 190, 344, 220, 110] as const;
const AHEAD = [120, 206, 92, 150, 60, 34] as const;
const STEP = 46;
const HEAD = 582;

export const voice: LayeredIcon = {
  ground: GRAPHITE,
  groups: [
    {
      specular: false,
      layers: [
        {
          path: SAID.map((h, at) =>
            rectPath(HEAD - (SAID.length - at) * STEP - 10, 512 - h, 20, h * 2, 10),
          ).join(''),
          run: [0, 170, 0, 854],
          light: [hue('red', 0.12), hue('red', -0.02)],
          tintable: 1,
        },
        {
          path: AHEAD.map((h, at) =>
            rectPath(HEAD + (at + 1) * STEP - 10, 512 - h, 20, h * 2, 10),
          ).join(''),
          light: hue('graphite', 0.1),
          dark: hue('graphite', -0.1),
          tintable: 0.44,
        },
        { path: rectPath(HEAD - 6, 150, 12, 724, 6), light: hue('paper'), tintable: 1 },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.6 },
      glass: { zoom: 1.35, rimZoom: 0.8, bevel: 60, dispersion: 0.4 },
      layers: [
        {
          path: circlePath(HEAD, 512, 92),
          middle: [HEAD, 512],
          light: hue('paper'),
          tintable: [0.6, 0.4],
          opacity: 0.26,
        },
      ],
    },
    {
      layers: [
        {
          path: circlePath(HEAD, 512, 40),
          run: [0, 472, 0, 552],
          light: [hue('red', 0.12), hue('red', -0.06)],
          tintable: 1,
        },
      ],
    },
  ],
};

/**
 * A line of the grid as it is seen through a thick plate: it leans outwards near the edge, where
 * `spread` makes it wider. Wider and fainter lines on each other are what a soft one looks like.
 */
function gridLine(at: number, stands: boolean, spread: number): string {
  const point = (along: number, side: number): string => {
    // 0 in the middle and 1 at the edge of the plate.
    const out = Math.abs(along - 512) / 461;
    const bend = Math.max(0, (out - 0.78) / 0.22) ** 2.2;
    const width = 6 + spread * Math.min(1, Math.max(0, (out - 0.6) / 0.36));
    const across = 512 + (at - 512) * (1 + 0.2 * bend) + side * width * 0.5;
    const [a, b] = [Math.round(along * 10) / 10, Math.round(across * 10) / 10];
    return stands ? `${b} ${a}` : `${a} ${b}`;
  };
  const steps = Array.from({ length: 25 }, (_, index) => 51 + index * 38.42);
  return (
    `M${steps.map((along) => point(along, -1)).join('L')}` +
    `L${steps
      .toReversed()
      .map((along) => point(along, 1))
      .join('L')}Z`
  );
}
/** Closer to each other at the edge, as the plate gathers them there. */
const GRID = [142, 328, 512, 696, 882] as const;
/** Sharp in the middle, and gone softly at the edge: how wide a line gets, and how much it covers. */
const GRID_LINES = [
  [0, 0.14, 0.15],
  [12, 0.035, 0.9],
  [26, 0.03, 0.9],
  [42, 0.022, 0.9],
] as const;
/** Green with a breath of mint. */
const beat = (lift: number): string => mixHex(hue('green', lift), hue('mint', lift), 0.35);
const grid = GRID_LINES.flatMap(([spread, opacity, fade]): IconLayer[] =>
  [true, false].map((stands) => ({
    path: GRID.map((at) => gridLine(at, stands, spread)).join(''),
    light: beat(0.24),
    tintable: 0.5,
    glow: [512, 512, 500],
    opacity,
    fade,
  })),
);

/** One beat with a soft wave before and after it: the middle, the width and the height of each. */
const WAVES = [
  [216, 40, -56],
  [392, 24, -330],
  [462, 24, 262],
  [690, 58, -128],
] as const;
/** Close to each other where the beat is steep, so that its tips are round. */
const STEPS = Array.from({ length: 134 }, (_, index) =>
  index < 34 ? index * 10 : index < 84 ? 340 + (index - 34) * 3.4 : 510 + (index - 84) * 10.4,
);
const PULSE = STEPS.map((x): Point => {
  const y = WAVES.reduce(
    (sum, [middle, wide, high]) => sum + high * Math.exp(-(((x - middle) / wide) ** 2)),
    540,
  );
  return [x, y];
});

/** Our own: the heartbeat of a machine over the grid of its paper. */
export const monitor: LayeredIcon = {
  ground: GRAPHITE,
  groups: [
    {
      specular: false,
      layers: grid,
    },
    {
      shadow: { kind: 'chromatic', opacity: 0.5 },
      layers: [
        {
          path: tracePath(PULSE, 30),
          run: [0, 200, 0, 800],
          light: [beat(0.48), beat(0.04)],
          dark: [beat(0.38), beat(0)],
          tintable: [1, 0.9],
        },
      ],
    },
  ],
};

const PADS: readonly IconHue[] = ['green', 'yellow', 'orange', 'red', 'magenta', 'cyan'];
const FADERS = [
  [560, 214],
  [644, 318],
  [728, 266],
] as const;
/** The studio keeps this much of its size, for room to the edges of the plate. */
const FIT = 0.86;
const fit = (value: number): number => Math.round((512 + (value - 512) * FIT) * 10) / 10;
const box = (x: number, y: number, width: number, height: number, r: number): string =>
  rectPath(fit(x), fit(y), width * FIT, height * FIT, r * FIT);
/** The front of the keyboard, over whole keys. */
const FRONT = box(152, 420, 720, 448, 68);
const KEY = 720 / 7;

/** A small studio: a display, faders and knobs, pads, and an octave of keys. */
export const audio: LayeredIcon = {
  ground: GRAPHITE,
  groups: [
    {
      layers: [
        {
          path: box(152, 156, 308, 208, 58),
          light: hue('ink'),
          tintable: 0.16,
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: FADERS.map(([x]) => box(x - 14, 160, 28, 200, 14)).join(''),
          light: hue('graphite', -0.38),
          tintable: 0.34,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path: FADERS.map(([x, y]) => box(x - 30, y - 15, 60, 30, 13)).join(''),
          light: hue('graphite', 0.8),
          tintable: 1,
        },
        {
          path: [202, 318].map((y) => circlePath(fit(830), fit(y), 43 * FIT)).join(''),
          light: [hue('graphite', 0.1), hue('graphite', -0.3)],
          run: [0, 160, 0, 360],
          tintable: [0.7, 0.5],
        },
      ],
    },
    {
      layers: PADS.map((name, at) => ({
        path: box(152 + at * 126, 398, 90, 90, 26),
        run: [0, 398, 0, 488] as const,
        light: [hue(name, 0.14), hue(name, -0.02)] as const,
        tintable: 0.9 - 0.1 * (at % 4),
      })),
    },
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      layers: [0, 1, 2, 3, 4, 5, 6].map((at) => ({
        path: box(152 + at * KEY + 3, 520, KEY - 6, 348, 3),
        within: FRONT,
        run: [0, 520, 0, 700] as const,
        light: [hue('graphite', 0.4), hue('paper')] as const,
        dark: [hue('graphite', 0.2), hue('graphite', 0.92)] as const,
        tintable: [0.7, 1] as const,
      })),
    },
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path: [1, 2, 4, 5, 6]
            .map(
              (at) =>
                `M${fit(152 + at * KEY - 31)} ${fit(520)}h53.4v146a14 14 0 0 1 -14 14h-25.4a14 14 0 0 1 -14 -14Z`,
            )
            .join(''),
          run: [0, 520, 0, 706],
          light: [hue('graphite', -0.9), hue('graphite', -0.7)],
          tintable: [0.04, 0.12],
          cut: true,
        },
      ],
    },
  ],
};
