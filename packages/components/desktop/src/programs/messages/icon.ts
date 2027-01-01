/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { LayeredIcon } from '@kgx/icons';

/** Original KazumiGX Messages icon: emerald gradient tile with floating frosted-glass speech bubble. */
export const messagesIcon: LayeredIcon = {
  ground: {
    light: ['#5ef278', '#1ec848'],
    dark: ['#268c3e', '#0d471d'],
  },
  groups: [
    {
      shadow: { kind: 'chromatic', opacity: 0.48 },
      translucency: 0.14,
      layers: [
        {
          path: 'M512 228C334 228 190 344 190 488C190 568 235 640 306 688C298 730 278 766 244 796C236 803 242 816 253 814C316 802 372 778 416 742C447 748 479 752 512 752C690 752 834 636 834 488C834 344 690 228 512 228Z',
          light: ['#ffffff', '#e7f8ec'],
          dark: ['#f4fcf6', '#bfe6ca'],
          tintable: [1, 0.88],
        },
      ],
    },
  ],
};
