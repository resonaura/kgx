/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { circlePath, hue, rectPath, type LayeredIcon } from '@kgx/icons';
import { PAPER } from './ground.js';

const [CAP, BASE] = [242, 782] as const;
/** A letter with thin and thick strokes: its body, its bar and its two feet. */
const LETTER =
  'M500 242H560L776 750H620L475 404L336 750H292Z' +
  'M396 584H560L574 618H382Z' +
  'M206 782V764C264 760 284 748 311 706H353C340 748 356 760 414 764V782Z' +
  'M548 782V764C606 760 620 748 603 706H758C778 750 792 762 844 764V782Z';
const line = (y: number): string => rectPath(0, y - 4, 1024, 8, 0);

/** Our own: a letter on the lines that it is drawn between, and the points that hold it. */
export const fonts: LayeredIcon = {
  ground: PAPER,
  groups: [
    {
      specular: false,
      layers: [
        {
          path: line(CAP) + line(BASE),
          light: hue('blue'),
          tintable: 0.5,
          opacity: 0.55,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      layers: [
        {
          path: LETTER,
          run: [0, CAP, 0, BASE],
          light: [hue('graphite', -0.62), hue('graphite', -0.9)],
          dark: [hue('paper'), hue('graphite', 0.7)],
          tintable: [1, 0.86],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      layers: [
        {
          path: circlePath(530, CAP, 34) + circlePath(206, BASE, 34) + circlePath(844, BASE, 34),
          light: [hue('cyan', 0.1), hue('blue')],
          run: [0, CAP - 34, 0, BASE + 34],
          tintable: 1,
        },
      ],
    },
  ],
};
