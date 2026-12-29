/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  around,
  circlePath,
  hue,
  rectPath,
  ringPath,
  type IconColors,
  type LayeredIcon,
} from '@kgx/icons';
import { PAPER } from '../art/ground.js';
import { engraving } from './engraving.js';

const PICTURE = rectPath(168, 168, 640, 640, 136);
const LOUPE = [664, 664] as const;

/** A metal of its own that keeps dark where a theme takes the colours away. */
const metal = (top: number, bottom: number, opacity: number): IconColors['monochrome'] => {
  const paint = [hue('graphite', top), hue('graphite', bottom)] as const;
  return { light: paint, dark: paint, lightOpacity: opacity, darkOpacity: opacity };
};
/** What a dark room leaves on the edge of the glass, from one angle to another. */
const shine = (from: number, to: number): string => {
  const at = (r: number, angle: number): string => around(LOUPE, r, angle).join(' ');
  return (
    `M${at(214, from)}A214 214 0 0 1 ${at(214, to)}Q${at(190, to - 4)} ${at(176, to - 14)}` +
    `A176 176 0 0 0 ${at(176, from + 14)}Q${at(190, from + 4)} ${at(214, from)}Z`
  );
};

/** Our own: a dune in the evening light, and the loupe of a printer that lies on it. */
export const viewer: LayeredIcon = {
  ground: PAPER,
  groups: [
    {
      layers: [
        {
          path: PICTURE,
          run: [260, 168, 560, 760],
          light: [hue('blue', 0.06), hue('cyan', 0.3)],
          dark: [hue('blue', -0.1), hue('cyan', 0.1)],
          tintable: [0.34, 0.3],
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: PICTURE,
          glow: [250, 560, 420],
          fade: 0,
          light: hue('paper'),
          dark: hue('magenta', 0.6),
          tintable: 1,
          opacity: 0.74,
        },
        {
          path: 'M100 560C260 420 360 690 540 560S720 330 840 380V840H100Z',
          within: PICTURE,
          run: [200, 460, 700, 800],
          light: [hue('magenta', 0.5), hue('violet', 0.24)],
          dark: [hue('magenta', 0.3), hue('violet', 0.04)],
          tintable: [0.86, 0.3],
        },
        {
          path: 'M100 690C250 600 360 760 520 690S700 600 840 640V840H100Z',
          within: PICTURE,
          run: [160, 640, 640, 820],
          light: [hue('yellow', 0.3), hue('coral', 0.24)],
          dark: [hue('orange', 0.2), hue('coral')],
          tintable: [0.6, 1],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.22 },
      glass: { zoom: 1.05, rimZoom: 1, bevel: 40, dispersion: 0.5 },
      layers: [
        {
          path: circlePath(...LOUPE, 224),
          middle: LOUPE,
          light: hue('paper'),
          tintable: [0.5, 0.3],
          opacity: 0.24,
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: shine(-8, 34) + shine(112, 214),
          run: [600, 460, 760, 880],
          light: hue('graphite', -0.4),
          dark: hue('graphite', -0.7),
          monochrome: metal(-0.74, -0.86, 0.9),
          tintable: 0.1,
          opacity: 0.62,
          fine: true,
        },
        {
          path: shine(224, 300),
          light: hue('paper'),
          tintable: 1,
          opacity: 0.7,
          fine: true,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.7 },
      layers: [
        {
          path: ringPath(...LOUPE, 170, 76),
          run: [LOUPE[0], LOUPE[1] - 170, LOUPE[0], LOUPE[1] + 170],
          light: [hue('graphite', -0.62), hue('graphite', -0.86)],
          dark: [hue('graphite', -0.6), hue('graphite', -0.88)],
          monochrome: metal(-0.62, -0.84, 0.97),
          tintable: [1, 0.8],
        },
      ],
    },
    {
      specular: false,
      layers: [
        // The ring is round: it takes light on its shoulders and falls to the eyepiece.
        {
          path: ringPath(...LOUPE, 170, 9),
          run: [LOUPE[0] - 90, LOUPE[1] - 150, LOUPE[0] + 90, LOUPE[1] + 150],
          light: hue('paper'),
          fade: 0.12,
          tintable: 0.8,
          opacity: 0.34,
        },
        {
          path: ringPath(...LOUPE, 114, 20),
          run: [LOUPE[0], LOUPE[1] - 114, LOUPE[0], LOUPE[1] + 114],
          light: [hue('ink'), hue('graphite', -0.3)],
          monochrome: metal(-0.96, -0.3, 1),
          tintable: [0.1, 0.3],
        },
        {
          path: engraving('VIEWER • 10X', LOUPE, { r: 137, height: 21, weight: 3.8 }),
          light: hue('graphite', 0.2),
          tintable: 0.5,
          opacity: 0.72,
          fine: true,
        },
      ],
    },
    {
      glass: { zoom: 1.7, rimZoom: 1, bevel: 70, dispersion: 0.4 },
      layers: [
        {
          path: circlePath(...LOUPE, 94),
          middle: [LOUPE[0] + 60, LOUPE[1] + 10],
          light: hue('paper'),
          tintable: [1, 0.7],
          opacity: 0.12,
        },
      ],
    },
  ],
};
