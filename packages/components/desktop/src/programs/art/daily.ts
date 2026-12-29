/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  circlePath,
  hue,
  linePath,
  rectPath,
  turnedRectPath,
  wirePath,
  type IconHue,
  type IconLayer,
  type LayeredIcon,
} from '@kgx/icons';
import { PAPER, plate } from './ground.js';

/** The programs of every day: mail, things to do, notes on the desktop, chains of actions. */

const ENVELOPE = rectPath(150, 274, 724, 476, 62);

export const mail: LayeredIcon = {
  ground: plate([hue('blue', 0.06), hue('blue', -0.04)]),
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      layers: [
        {
          path: ENVELOPE,
          run: [0, 274, 0, 750],
          light: [hue('cyan', 0.7), hue('blue', 0.78)],
          dark: [hue('blue', -0.2), hue('blue', 0.02)],
          tintable: [0.4, 0.52],
        },
      ],
    },
    {
      // The side that is folded up from below.
      specular: false,
      layers: [
        {
          path: 'M130 770L452 500Q512 458 572 500L894 770Z',
          within: ENVELOPE,
          run: [0, 480, 0, 750],
          light: [hue('blue', 0.84), hue('blue', 0.9)],
          dark: [hue('blue', 0.12), hue('blue', 0.2)],
          tintable: [0.56, 0.68],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.26 },
      glass: { zoom: 1.04, rimZoom: 0.96, bevel: 30 },
      layers: [
        {
          path: 'M158 306Q168 274 212 274H812Q856 274 866 306Q870 322 852 338L570 578Q512 624 454 578L172 338Q154 322 158 306Z',
          middle: [512, 420],
          run: [0, 274, 0, 610],
          light: [hue('paper'), hue('paper')],
          dark: [hue('cyan', 0.42), hue('blue', 0.3)],
          tintable: [1, 0.9],
          opacity: 0.96,
        },
      ],
    },
  ],
};

const TASKS: readonly (readonly [IconHue, number])[] = [
  ['blue', 300],
  ['coral', 512],
  ['orange', 724],
];

export const reminders: LayeredIcon = {
  ground: PAPER,
  groups: [
    {
      specular: false,
      layers: [
        {
          path: TASKS.map(([, y]) => rectPath(404, y - 11, 444, 22, 11)).join(''),
          light: hue('graphite', 0.5),
          dark: hue('graphite', -0.16),
          tintable: 0.66,
        },
      ],
    },
    {
      shadow: { kind: 'chromatic', opacity: 0.26 },
      layers: TASKS.map(([name, y]) => ({
        path: circlePath(250, y, 78),
        run: [0, y - 78, 0, y + 78] as const,
        light: [hue(name, 0.1), hue(name, -0.03)] as const,
        tintable: [0.94, 0.78] as const,
      })),
    },
    {
      specular: false,
      layers: [
        {
          path: wirePath(
            [
              [216, 302],
              [241, 327],
              [285, 275],
            ],
            20,
          ),
          light: hue('paper'),
          tintable: 0.1,
          cut: true,
        },
        {
          path: TASKS.slice(1)
            .map(([, y]) => circlePath(250, y, 42))
            .join(''),
          light: hue('paper'),
          dark: hue('graphite', -0.74),
          tintable: 0.16,
          cut: true,
        },
      ],
    },
  ],
};

const note = (
  name: IconHue,
  middle: readonly [number, number],
  size: number,
  turn: number,
): IconLayer => ({
  path: turnedRectPath(middle, size, size, 76, turn),
  middle,
  run: [0, middle[1] - size / 2, 0, middle[1] + size / 2],
  light: [hue(name, 0.3), hue(name, 0.12)],
  dark: [hue(name, 0.16), hue(name, -0.1)],
  tintable: [0.7, 0.5],
  opacity: 0.88,
});

export const stickies: LayeredIcon = {
  ground: PAPER,
  groups: [
    { shadow: { kind: 'neutral', opacity: 0.14 }, layers: [note('cyan', [632, 392], 420, 10)] },
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      glass: { zoom: 1.06, rimZoom: 0.88, bevel: 50 },
      layers: [{ ...note('yellow', [456, 580], 500, -5), tintable: [1, 0.8], opacity: 0.94 }],
    },
    {
      specular: false,
      layers: [
        {
          path:
            turnedRectPath([451, 524], 316, 24, 12, -5) +
            turnedRectPath([457, 604], 316, 24, 12, -5) +
            turnedRectPath([404, 688], 196, 24, 12, -5),
          light: hue('orange', -0.36),
          tintable: 0.1,
          cut: true,
          opacity: 0.5,
        },
      ],
    },
  ],
};

/** A link of a chain, lying aslant. */
const link = (x: number, y: number): string =>
  linePath([x - 116, y + 116], [x + 116, y - 116], 272);

export const shortcuts: LayeredIcon = {
  ground: plate([hue('indigo', 0.06), hue('indigo', -0.3)]),
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path: link(456, 456),
          run: [220, 220, 600, 600],
          light: [hue('orange', 0.1), hue('coral', 0.04)],
          dark: [hue('orange'), hue('coral', -0.06)],
          tintable: [0.7, 0.5],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      glass: { zoom: 0.94, rimZoom: 1.08, bevel: 60 },
      layers: [
        {
          path: link(568, 568),
          middle: [568, 568],
          run: [430, 430, 800, 800],
          light: [hue('cyan', 0.12), hue('blue', 0.06)],
          dark: [hue('cyan', 0.02), hue('blue', -0.04)],
          tintable: [0.7, 0.5],
          opacity: 0.86,
        },
      ],
    },
    {
      // What the one hands to the other.
      specular: false,
      layers: [
        {
          path: link(456, 456),
          within: link(568, 568),
          run: [350, 674, 674, 350],
          light: [hue('magenta', 0.24), hue('violet', 0.34)],
          dark: [hue('magenta', 0.1), hue('violet', 0.2)],
          tintable: [1, 0.86],
          opacity: 0.94,
        },
      ],
    },
  ],
};
