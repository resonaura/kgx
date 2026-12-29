/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  circlePath,
  hue,
  polygonPath,
  rectPath,
  turnedRectPath,
  wirePath,
  type IconGroup,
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

/** One action: a tile of glass that lies, seen from above. */
const action = (
  y: number,
  light: IconLayer['light'],
  tintable: IconLayer['tintable'],
  opacity: number,
): IconGroup => ({
  shadow: { kind: 'neutral', opacity: 0.45 },
  ...(opacity < 1 ? { glass: { zoom: 0.98, rimZoom: 1.06, bevel: 40, dispersion: 0.2 } } : {}),
  layers: [
    {
      path: polygonPath(
        [
          [512, y - 200],
          [844, y],
          [512, y + 200],
          [180, y],
        ],
        92,
      ),
      middle: [512, y],
      run: [314, y - 120, 710, y + 120],
      light,
      tintable,
      opacity,
    },
  ],
});

/** Our own: actions that lie on each other and are one. */
export const shortcuts: LayeredIcon = {
  ground: plate([hue('violet', -0.32), hue('indigo', -0.4)]),
  groups: [
    action(654, [hue('blue', 0.1), hue('violet', 0.1)], [0.4, 0.3], 1),
    action(512, [hue('violet', 0.3), hue('magenta', 0.06)], [0.68, 0.55], 0.84),
    action(370, [hue('pink', 0.16), hue('orange', 0.1)], [0.96, 0.8], 0.88),
  ],
};
