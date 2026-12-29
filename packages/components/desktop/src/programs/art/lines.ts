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

/** Up and down in long strokes, as a day on the market goes. */
const PRICES: readonly Point[] = [
  [20, 676],
  [122, 606],
  [198, 652],
  [306, 512],
  [410, 724],
  [512, 492],
  [580, 536],
  [660, 336],
  [768, 604],
  [856, 452],
  [916, 498],
  [1004, 262],
];
const CROSS = [660, 352] as const;
/** The same with each turn as a bend that begins this far from it. */
const BEND = 44;
const COURSE: readonly Point[] = PRICES.flatMap((turn, index) => {
  const [before, after] = [PRICES[index - 1], PRICES[index + 1]];
  if (!before || !after) return [turn];
  const towards = (to: Point): Point => {
    const [dx, dy] = [to[0] - turn[0], to[1] - turn[1]];
    const part = Math.min(0.5, BEND / Math.hypot(dx, dy));
    return [turn[0] + dx * part, turn[1] + dy * part];
  };
  const [from, to] = [towards(before), towards(after)];
  return Array.from({ length: 13 }, (_, step): Point => {
    const t = step / 12;
    const along = (axis: 0 | 1): number =>
      (1 - t) ** 2 * from[axis] + 2 * t * (1 - t) * turn[axis] + t ** 2 * to[axis];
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
          // The light of a screen behind the line.
          path: 'M0 0H1024V1024H0Z',
          glow: [512, 560, 560],
          fade: 0,
          light: hue('slate', 0.1),
          tintable: 0,
          opacity: 0.42,
        },
        {
          path: [212, 392, 572, 846].map((x) => rectPath(x - 4, 0, 8, 1024, 0)).join(''),
          light: hue('paper'),
          tintable: 0.6,
          opacity: 0.2,
        },
        {
          path: `M${COURSE.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}V1024H20Z`,
          light: hue('slate', 0.3),
          tintable: 0.8,
          run: [0, 330, 0, 960],
          fade: 0,
          opacity: 0.4,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.6 },
      layers: [
        {
          path: tracePath(COURSE, 24),
          run: [0, 262, 0, 724],
          light: [hue('paper'), hue('graphite', 0.82)],
          tintable: [1, 0.86],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.5 },
      layers: [
        {
          path: rectPath(CROSS[0] - 10, 0, 20, 1024, 0),
          run: [0, 0, 0, 1024],
          light: [hue('cyan', -0.04), hue('blue', 0.06)],
          tintable: [0.8, 0.6],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.5 },
      glass: { zoom: 1.3, rimZoom: 0.84, bevel: 60, dispersion: 0.4 },
      layers: [
        {
          path: circlePath(...CROSS, 104),
          middle: CROSS,
          light: hue('paper'),
          tintable: [0.6, 0.4],
          opacity: 0.2,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path: circlePath(...CROSS, 52),
          run: [0, CROSS[1] - 52, 0, CROSS[1] + 52],
          light: [hue('cyan', 0.24), hue('blue')],
          tintable: 1,
        },
      ],
    },
  ],
};

const SAID = [25, 62, 39, 126, 249, 160, 289, 185, 92] as const;
const AHEAD = [101, 173, 77, 126, 50, 29] as const;
const STEP = 39;
const HEAD = 571;

export const voice: LayeredIcon = {
  ground: GRAPHITE,
  groups: [
    {
      specular: false,
      layers: [
        {
          path: SAID.map((h, at) =>
            rectPath(HEAD - (SAID.length - at) * STEP - 9, 512 - h, 18, h * 2, 9),
          ).join(''),
          run: [0, 170, 0, 854],
          light: [hue('red', 0.12), hue('red', -0.02)],
          tintable: 1,
        },
        {
          path: AHEAD.map((h, at) =>
            rectPath(HEAD + (at + 1) * STEP - 9, 512 - h, 18, h * 2, 9),
          ).join(''),
          light: hue('paper'),
          tintable: 0.6,
        },
      ],
    },
    {
      // Where it is now.
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path:
            rectPath(HEAD - 7, 208, 14, 608, 7) +
            circlePath(HEAD, 208, 29) +
            circlePath(HEAD, 816, 29),
          run: [0, 126, 0, 898],
          light: [hue('blue', 0.34), hue('blue', 0.16)],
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
