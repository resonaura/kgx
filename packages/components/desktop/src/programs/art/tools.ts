/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  around,
  circlePath,
  hue,
  linePath,
  polygonPath,
  rectPath,
  ringPath,
  type LayeredIcon,
} from '@kgx/icons';
import { GRAPHITE, PAPER, plate, STEEL } from './ground.js';

/** The tools that look after the machine: its disks, printers, messages and parts. */

const PLATTER = [480, 512] as const;

export const disk: LayeredIcon = {
  ground: STEEL,
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path: circlePath(...PLATTER, 310),
          run: [280, 230, 680, 800],
          light: [hue('paper'), hue('graphite', 0.6)],
          dark: [hue('graphite', 0.3), hue('graphite', -0.2)],
          tintable: [0.7, 0.44],
        },
      ],
    },
    {
      specular: false,
      layers: [-64, 116].map((at) => ({
        // The light on what turns lies in two wedges.
        path: `M${PLATTER.join(' ')}L${around(PLATTER, 304, at).join(' ')}A304 304 0 0 1 ${around(PLATTER, 304, at + 50).join(' ')}Z`,
        glow: [...PLATTER, 304] as const,
        fade: 0.5,
        light: hue('paper'),
        tintable: 1,
        opacity: 0.36,
      })),
    },
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      layers: [
        {
          path: ringPath(...PLATTER, 104, 64),
          run: [0, 408, 0, 616],
          light: [hue('graphite', -0.4), hue('graphite', -0.62)],
          dark: [hue('graphite', 0.8), hue('graphite', 0.5)],
          tintable: [1, 0.84],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.6 },
      layers: [
        {
          path:
            polygonPath(
              [
                [780, 262],
                [842, 300],
                [622, 660],
                [590, 640],
              ],
              14,
            ) + circlePath(806, 290, 70),
          run: [840, 230, 600, 660],
          light: [hue('blue', 0.14), hue('blue', -0.06)],
          tintable: [1, 0.86],
        },
      ],
    },
    { layers: [{ path: circlePath(806, 290, 26), light: hue('paper'), tintable: 0.2, cut: true }] },
  ],
};

export const console: LayeredIcon = {
  ground: GRAPHITE,
  groups: [
    {
      specular: false,
      layers: [
        {
          path:
            circlePath(230, 316, 32) +
            rectPath(310, 290, 420, 52, 26) +
            circlePath(230, 708, 32) +
            rectPath(310, 682, 340, 52, 26),
          light: hue('graphite', -0.28),
          tintable: 0.36,
        },
      ],
    },
    {
      shadow: { kind: 'chromatic', opacity: 0.6 },
      layers: [
        {
          path: circlePath(230, 512, 32) + rectPath(310, 486, 516, 52, 26),
          run: [0, 480, 0, 544],
          light: [hue('yellow', 0.3), hue('orange', 0.2)],
          tintable: 1,
        },
      ],
    },
  ],
};

export const print: LayeredIcon = {
  ground: STEEL,
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.2 },
      layers: [
        {
          path: 'M368 196H656Q712 196 712 252V324H312V252Q312 196 368 196Z',
          light: hue('paper'),
          dark: hue('graphite', 0.4),
          tintable: 0.7,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path: rectPath(150, 324, 724, 380, 104),
          run: [0, 324, 0, 704],
          light: [hue('graphite', -0.36), hue('graphite', -0.62)],
          dark: [hue('graphite', -0.1), hue('graphite', -0.44)],
          tintable: [0.5, 0.3],
        },
      ],
    },
    {
      specular: false,
      layers: [
        { path: rectPath(272, 520, 480, 44, 22), light: hue('ink'), tintable: 0.02, cut: true },
        { path: circlePath(778, 424, 22), light: hue('green'), tintable: 1 },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path: 'M312 542H712V772Q712 836 648 836H376Q312 836 312 772Z',
          run: [0, 542, 0, 640],
          light: [hue('graphite', 0.4), hue('paper')],
          dark: [hue('graphite'), hue('graphite', 0.8)],
          tintable: [0.6, 1],
        },
      ],
    },
  ],
};

const PINS = [392, 512, 632] as const;

export const sysinfo: LayeredIcon = {
  ground: PAPER,
  groups: [
    {
      specular: false,
      layers: [
        {
          path: PINS.map(
            (at) =>
              `M${at - 20} 252v-60a20 20 0 0 1 40 0v60ZM${at + 20} 772v60a20 20 0 0 1 -40 0v-60Z` +
              `M252 ${at + 20}h-60a20 20 0 0 1 0 -40h60ZM772 ${at - 20}h60a20 20 0 0 1 0 40h-60Z`,
          ).join(''),
          light: hue('graphite', 0.34),
          dark: hue('graphite', -0.2),
          tintable: 0.5,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path: rectPath(252, 252, 520, 520, 124),
          run: [300, 252, 700, 772],
          light: [hue('slate', -0.36), hue('slate', -0.66)],
          dark: [hue('slate', 0.1), hue('slate', -0.36)],
          tintable: [0.44, 0.26],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.2 },
      layers: [
        {
          path: circlePath(512, 398, 40) + linePath([512, 510], [512, 640], 68),
          light: hue('paper'),
          tintable: 1,
        },
      ],
    },
  ],
};

const MIDDLE = [512, 512] as const;

export const voiceover: LayeredIcon = {
  ground: plate([hue('violet', 0.12), hue('indigo', 0.04)]),
  groups: [
    {
      specular: false,
      layers: [
        {
          path: ringPath(...MIDDLE, 392, 26),
          light: hue('paper'),
          dark: hue('violet', 0.2),
          tintable: 0.7,
          opacity: 0.44,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.34 },
      layers: [
        {
          path: circlePath(...MIDDLE, 300),
          run: [0, 212, 0, 812],
          light: [hue('paper'), hue('violet', 0.82)],
          dark: [hue('violet', 0.24), hue('violet', -0.1)],
          tintable: [1, 0.84],
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path:
            circlePath(512, 362, 46) +
            linePath([384, 446], [512, 470], 42) +
            linePath([512, 470], [640, 446], 42) +
            rectPath(471, 452, 82, 140, 36) +
            linePath([493, 570], [450, 680], 42) +
            linePath([531, 570], [574, 680], 42),
          light: hue('violet', -0.08),
          dark: hue('paper'),
          tintable: 0.06,
          cut: true,
        },
      ],
    },
  ],
};
