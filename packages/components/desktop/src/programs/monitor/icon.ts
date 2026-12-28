/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { linePath, rectPath, type LayeredIcon } from '@kgx/icons';

/** Our own: four bars of a busy machine with its pulse going over them. */
const BARS = [
  [236, 560],
  [384, 440],
  [532, 508],
  [680, 356],
] as const;
const FLOOR = 768;
const WIDTH = 108;

const PULSE = [
  [196, 420],
  [356, 420],
  [430, 268],
  [540, 560],
  [622, 336],
  [676, 420],
  [828, 420],
] as const;

export const monitor: LayeredIcon = {
  ground: { light: ['#2b3a55', '#101828'], dark: ['#1b2536', '#090d16'] },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      translucency: 0.2,
      layers: [
        {
          path: BARS.map(([x, y]) => rectPath(x, y, WIDTH, FLOOR - y, 30)).join(''),
          light: ['#5bd0ff', '#2d6bf0'],
          dark: ['#48b4ea', '#2357cf'],
          tintable: [0.55, 0.34],
        },
      ],
    },
    {
      shadow: { kind: 'chromatic', opacity: 0.6 },
      layers: [
        {
          path: PULSE.slice(1)
            .map((to, index) => linePath(PULSE[index] ?? to, to, 40))
            .join(''),
          light: ['#d8ffe6', '#4be08a'],
          dark: ['#c4f7d6', '#3fcf7c'],
          tintable: [1, 0.86],
        },
      ],
    },
  ],
};
