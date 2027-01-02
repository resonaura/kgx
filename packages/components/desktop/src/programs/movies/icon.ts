/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LayeredIcon } from '@kgx/icons';

/**
 * Single tangent-continuous (G1) curved cinema screen silhouette (1.90:1 center aspect,
 * centered at 512×512 with smooth rounded corners and natural concave cinema arc).
 */
const CURVED_SCREEN =
  'M 148 336 ' +
  'C 148 300, 166 284, 200 290 ' +
  'C 390 326, 634 326, 824 290 ' +
  'C 858 284, 876 300, 876 336 ' +
  'L 876 688 ' +
  'C 876 724, 858 740, 824 734 ' +
  'C 634 698, 390 698, 200 734 ' +
  'C 166 740, 148 724, 148 688 Z';

/**
 * Cinema icon: uniform flat black tile with a single clean neutral Liquid Glass curved cinema
 * screen rendered via the `@kgx/icons` glass lens shader. Pure flat fill, no harsh gradient,
 * no duplicate screen layer, no bottom bar, no manual tile rim (shell owns the rim).
 */
export const cinemaIcon: LayeredIcon = {
  ground: {
    light: '#0a0a0a',
    dark: '#0a0a0a',
  },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      glass: { zoom: 1.05, rimZoom: 0.96, bevel: 24, dispersion: 0 },
      layers: [
        {
          path: CURVED_SCREEN,
          middle: [512, 512],
          run: [200, 280, 824, 744],
          light: ['#ffffff', '#f5f6f8'],
          dark: ['#ffffff', '#f0f1f4'],
          tintable: [1, 0.9],
          opacity: 1,
          fade: 0.82,
        },
      ],
    },
  ],
};
