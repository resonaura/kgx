/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LayeredIcon } from '@kgx/icons';

/**
 * Original KazumiGX Music icon: deep crimson-coral Liquid Glass squircle with crisp floating
 * frosted double eighth-note emblem and subtle specular highlight.
 */
export const musicIcon: LayeredIcon = {
  ground: {
    light: ['#ff5c72', '#d91642'],
    dark: ['#c81c44', '#59081d'],
  },
  groups: [
    {
      shadow: { kind: 'chromatic', opacity: 0.56 },
      translucency: 0.16,
      glass: { zoom: 1.04, rimZoom: 1.02, bevel: 10 },
      layers: [
        {
          // Connected beamed double eighth-note with smoothly tilted elliptical noteheads.
          path: 'M726 206L406 274C386 278 372 295 372 315V624C347 610 315 606 283 616C231 632 200 682 214 728C228 774 281 798 333 782C379 768 410 729 412 686V412L696 352V564C671 550 639 546 607 556C555 572 524 622 538 668C552 714 605 738 657 722C704 708 735 668 736 624V244C736 221 748 201 726 206Z',
          light: ['#ffffff', '#ffe6ec'],
          dark: ['#fff5f7', '#ffc7d4'],
          tintable: [1, 0.9],
        },
      ],
    },
  ],
};
