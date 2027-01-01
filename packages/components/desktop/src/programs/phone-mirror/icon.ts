/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { hue, rectPath, type LayeredIcon } from '@kgx/icons';
import { plate } from '../art/ground.js';

const BACK_PHONE = rectPath(292, 168, 326, 560, 62);
const FRONT_PHONE = rectPath(406, 296, 326, 560, 62);
const HOME_BAR = rectPath(506, 814, 126, 12, 6);

/**
 * Phone Mirror icon: sky-blue plate with a deep royal-blue phone behind and a second liquid-glass
 * phone refracting over it via the `@kgx/icons` glass lens shader (like Viewer).
 */
export const phoneMirrorIcon: LayeredIcon = {
  ground: plate(['#6bb3ff', '#2772fc']),
  groups: [
    {
      shadow: { kind: 'chromatic', opacity: 0.3 },
      layers: [
        {
          path: BACK_PHONE,
          run: [292, 168, 618, 728],
          light: ['#2034a8', '#14217a'],
          dark: ['#2b54c4', '#162d7a'],
          tintable: [0.34, 0.22],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.22 },
      glass: { zoom: 1.06, rimZoom: 0.95, bevel: 36, dispersion: 0.22 },
      layers: [
        {
          path: FRONT_PHONE,
          middle: [569, 576],
          run: [724, 304, 414, 846],
          light: [hue('paper'), hue('cyan', 0.44)],
          dark: [hue('cyan', 0.65), hue('blue', 0.22)],
          tintable: [1, 0.56],
          opacity: 0.42,
          fade: 0.12,
        },
        {
          path: FRONT_PHONE,
          glow: [676, 396, 300],
          light: hue('paper'),
          dark: hue('cyan', 0.72),
          tintable: 1,
          opacity: 0.46,
          fade: 0,
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: HOME_BAR,
          light: hue('paper'),
          dark: hue('paper'),
          tintable: 1,
          opacity: 0.9,
          fine: true,
        },
      ],
    },
  ],
};
