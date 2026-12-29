/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { hue, rectPath, type LayeredIcon } from '@kgx/icons';
import { PAPER } from '../art/ground.js';

const LINE = 44;
const line = (x: number, y: number, width: number): string =>
  rectPath(x, y - LINE / 2, width, LINE, LINE / 2);

const [X, TOP, BOTTOM] = [620, 208, 816] as const;
const [HALF, ARM, BEND] = [27, 96, 62] as const;
/** The mark of a text pointer as one outline: a stem that opens to both sides at its ends. */
const CARET = [
  `M${X - HALF} ${TOP + BEND + 46}`,
  `C${X - HALF} ${TOP + BEND + 8} ${X - HALF - 14} ${TOP + 54} ${X - ARM} ${TOP + 54}`,
  `A27 27 0 0 1 ${X - ARM} ${TOP}`,
  `C${X - 52} ${TOP} ${X - 20} ${TOP + 12} ${X} ${TOP + 34}`,
  `C${X + 20} ${TOP + 12} ${X + 52} ${TOP} ${X + ARM} ${TOP}`,
  `A27 27 0 0 1 ${X + ARM} ${TOP + 54}`,
  `C${X + HALF + 14} ${TOP + 54} ${X + HALF} ${TOP + BEND + 8} ${X + HALF} ${TOP + BEND + 46}`,
  `V${BOTTOM - BEND - 46}`,
  `C${X + HALF} ${BOTTOM - BEND - 8} ${X + HALF + 14} ${BOTTOM - 54} ${X + ARM} ${BOTTOM - 54}`,
  `A27 27 0 0 1 ${X + ARM} ${BOTTOM}`,
  `C${X + 52} ${BOTTOM} ${X + 20} ${BOTTOM - 12} ${X} ${BOTTOM - 34}`,
  `C${X - 20} ${BOTTOM - 12} ${X - 52} ${BOTTOM} ${X - ARM} ${BOTTOM}`,
  `A27 27 0 0 1 ${X - ARM} ${BOTTOM - 54}`,
  `C${X - HALF - 14} ${BOTTOM - 54} ${X - HALF} ${BOTTOM - BEND - 8} ${X - HALF} ${BOTTOM - BEND - 46}Z`,
].join('');

/** Our own: lines of a text, and the pointer of glass that stands where it goes on. */
export const editor: LayeredIcon = {
  ground: PAPER,
  groups: [
    {
      specular: false,
      layers: [
        {
          path: line(188, 342, 648) + line(188, 682, 290),
          light: hue('graphite', 0.62),
          dark: hue('graphite', -0.36),
          tintable: 0.36,
        },
        {
          path: line(188, 512, 340),
          light: hue('graphite', -0.3),
          dark: hue('graphite', 0.44),
          tintable: 0.7,
        },
      ],
    },
    {
      shadow: { kind: 'chromatic', opacity: 0.5 },
      glass: { zoom: 1.12, rimZoom: 0.9, bevel: 22, dispersion: 0.3 },
      layers: [
        {
          path: CARET,
          middle: [X, 512],
          run: [0, TOP, 0, BOTTOM],
          light: [hue('cyan', 0.06), hue('blue')],
          tintable: [1, 0.84],
          opacity: 0.88,
        },
      ],
    },
  ],
};
