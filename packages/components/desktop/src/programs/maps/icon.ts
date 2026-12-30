/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { circlePath, type LayeredIcon } from '@kgx/icons';

const PIN =
  'M512 172C383 172 292 266 292 384C292 512 402 590 486 694C500 711 524 711 538 694C622 590 732 512 732 384C732 266 641 172 512 172Z';

/** A town by the water, a way through it, and the place where the way ends. */
export const mapsIcon: LayeredIcon = {
  ground: { light: ['#f8f6f0', '#e6e3d9'], dark: ['#33383f', '#15181c'] },
  groups: [
    {
      specular: false,
      layers: [
        {
          path: 'M560 0H1024V452C900 470 800 396 704 300C640 236 570 130 560 0Z',
          run: [792, 0, 792, 460],
          light: ['#5fdc7c', '#2fbd58'],
          dark: ['#2f8f4c', '#1f6e39'],
          tintable: [0.42, 0.3],
        },
        {
          path: 'M1024 596V1024H600C640 900 690 830 780 772C870 714 900 640 1024 596Z',
          run: [820, 596, 820, 1024],
          light: ['#5cc4ff', '#1e8dfa'],
          dark: ['#1c70b8', '#12508c'],
          tintable: [0.5, 0.34],
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: 'M0 300L1024 610V690L0 380Z',
          light: '#ffffff',
          dark: '#59616b',
          tintable: 0.5,
        },
        {
          path: 'M170 0H246L300 470L640 1024H556L228 490Z',
          light: '#ffffff',
          dark: '#59616b',
          tintable: 0.5,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.5 },
      layers: [
        {
          path: PIN + circlePath(512, 384, 84),
          evenOdd: true,
          run: [512, 172, 512, 708],
          light: ['#ff6a5c', '#ea1f2f'],
          dark: ['#ff6355', '#d81a2b'],
          tintable: [1, 0.86],
        },
        {
          path: circlePath(512, 384, 84),
          light: ['#ffffff', '#f1f3f7'],
          dark: ['#ffffff', '#e6eaf0'],
          tintable: 0.2,
        },
      ],
    },
  ],
};
