/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { hue, rectPath, type IconColors, type IconLayer, type LayeredIcon } from '@kgx/icons';

/** Where the pages with their tabs begin, beside the cover. */
const PAGES = 858;
/** In the middle of the cover, which ends before the pages. */
const LETTER =
  'M271 696L413 320L495 320L637 696L558 696L526 604L382 604L350 696Z' + 'M405 538L503 538L454 396Z';

const tab = (
  top: number,
  bottom: number,
  light: IconColors['light'],
  dark: IconColors['dark'],
  tintable: number,
): IconLayer => ({
  path: rectPath(PAGES, top, 1024 - PAGES, bottom - top, 0),
  light,
  ...(dark === undefined ? {} : { dark }),
  tintable,
});

/** Our own: a silver book of letters, with the tabs of its parts at the side. */
export const fonts: LayeredIcon = {
  ground: {
    light: [hue('graphite', 0.52), hue('graphite', 0.22)],
    dark: [hue('graphite', -0.42), hue('graphite', -0.68)],
  },
  groups: [
    {
      specular: false,
      layers: [
        tab(0, 360, hue('paper'), hue('graphite', 0.5), 0.9),
        tab(360, 664, hue('graphite', 0.72), hue('graphite', 0.1), 0.56),
        tab(664, 1024, hue('graphite', 0.46), hue('graphite', -0.24), 0.32),
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      specular: false,
      layers: [
        {
          // The edge of the cover.
          path: rectPath(PAGES - 8, 0, 8, 1024, 0),
          light: hue('graphite', 0.7),
          dark: hue('graphite', -0.1),
          tintable: 0.5,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      layers: [
        {
          path: LETTER,
          evenOdd: true,
          light: [hue('paper'), hue('graphite', 0.9)],
          tintable: [1, 0.9],
        },
      ],
    },
  ],
};
