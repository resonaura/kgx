/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { hue, polygonPath, rectPath, type LayeredIcon } from '@kgx/icons';
import { plate } from '../art/ground.js';

/**
 * Original KazumiGX App Store icon:
 * Deep sapphire-to-cyan Liquid Glass squircle plate with an original geometric "A" crafted
 * from three chamfered architectural bars and cyan-blue glass refraction (zero vendor paths).
 */
const LEFT_STRUT = polygonPath(
  [
    [454, 212],
    [536, 212],
    [352, 768],
    [252, 768],
  ],
  34,
);

const RIGHT_STRUT = polygonPath(
  [
    [488, 212],
    [570, 212],
    [772, 768],
    [672, 768],
  ],
  34,
);

const CROSS_BAR = rectPath(236, 566, 552, 86, 43);

export const appStoreIcon: LayeredIcon = {
  ground: plate(['#3bc4ff', '#145bf0']),
  groups: [
    {
      shadow: { kind: 'chromatic', opacity: 0.36 },
      layers: [
        {
          path: LEFT_STRUT,
          run: [252, 212, 536, 768],
          light: ['#e9f9ff', '#b2e4ff'],
          dark: ['#9ad8ff', '#4ea2ff'],
          tintable: [0.95, 0.72],
        },
        {
          path: RIGHT_STRUT,
          run: [488, 212, 772, 768],
          light: ['#ffffff', '#cceeff'],
          dark: ['#c5eaff', '#63b4ff'],
          tintable: [1, 0.78],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      glass: { zoom: 1.07, rimZoom: 0.96, bevel: 32, dispersion: 0.24 },
      layers: [
        {
          path: CROSS_BAR,
          middle: [512, 609],
          run: [236, 566, 788, 652],
          light: [hue('paper'), hue('cyan', 0.45)],
          dark: [hue('cyan', 0.75), hue('blue', 0.32)],
          tintable: [1, 0.65],
          opacity: 0.92,
        },
      ],
    },
  ],
};
