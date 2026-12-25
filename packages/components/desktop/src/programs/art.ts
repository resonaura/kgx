/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  around,
  circlePath,
  linePath,
  polygonPath,
  rectPath,
  type IconPaint,
  type LayeredIcon,
} from '@kgx/icons';
import { editor } from './editor/icon.js';
import { viewer } from './viewer/icon.js';

/** Icons of our own for the programs of the shell, in layers: every theme comes from these. */

const CENTER = [512, 512] as const;
const WHITE = '#ffffff';
const GRAPHITE: IconPaint = ['#3a3b40', '#141416'];
const SILVER: IconPaint = ['#fbfbfd', '#dfe1e6'];

/** Paths of the same kind at every place of a grid. */
const grid = (
  xs: readonly number[],
  ys: readonly number[],
  draw: (x: number, y: number) => string,
): string => ys.flatMap((y) => xs.map((x) => draw(x, y))).join('');

const spin = (count: number, draw: (degrees: number, index: number) => string): string =>
  Array.from({ length: count }, (_, index) => draw((index * 360) / count, index)).join('');

/** Our own: a folder of frosted glass on blue, open enough to show the sheet in it. */
const files: LayeredIcon = {
  ground: { light: ['#4db4ff', '#0a5fe6'], dark: ['#12366f', '#081a3c'] },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.35 },
      layers: [
        {
          path: 'M212 344c0-37 27-64 64-64h142c22 0 39 7 54 22l34 34h242c37 0 64 27 64 64v292c0 37-27 64-64 64H276c-37 0-64-27-64-64Z',
          light: ['#9fd4ff', '#5aa9fa'],
          dark: ['#3f86dc', '#2461b4'],
          tintable: [0.4, 0.3],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      specular: false,
      layers: [
        {
          path: rectPath(268, 392, 488, 280, 22),
          light: WHITE,
          dark: '#cfe2fb',
          tintable: 0.72,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.45 },
      translucency: 0.22,
      layers: [
        {
          path: rectPath(188, 450, 648, 314, 60),
          light: ['#f4faff', '#b9dcff'],
          dark: ['#8fc0ff', '#3f7fd8'],
          tintable: [1, 0.72],
        },
      ],
    },
  ],
};

const COLUMNS = [402, 512, 622] as const;
const ROWS = [500, 610, 720] as const;
const key = (x: number, y: number): string => circlePath(x, y, 41);

/** A pocket calculator: a display and three rows of three round keys, the last ones in orange. */
const calculator: LayeredIcon = {
  ground: { light: ['#dcdde0', '#b6b8bd'], dark: ['#2f3034', '#121214'] },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.45 },
      layers: [
        {
          path: rectPath(312, 204, 400, 616, 64),
          light: ['#35363a', '#1b1b1e'],
          dark: ['#4b4c52', '#303136'],
          tintable: [0.34, 0.24],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.3 },
      layers: [
        {
          path: rectPath(361, 256, 302, 146, 26),
          light: ['#83868d', '#6d7077'],
          dark: ['#8d9098', '#73767d'],
          tintable: 0.55,
        },
        {
          path: grid(COLUMNS.slice(0, 2), ROWS, key),
          light: ['#ffffff', '#d5d6da'],
          dark: ['#e6e7ea', '#bfc0c5'],
          tintable: [0.8, 0.66],
        },
        {
          path: grid(COLUMNS.slice(2), ROWS, key),
          light: ['#ffa928', '#ff8800'],
          dark: ['#ff9f1c', '#ef7d00'],
          tintable: 1,
        },
      ],
    },
  ],
};

const notes: LayeredIcon = {
  ground: { light: ['#ffffff', '#f1f0ec'], dark: ['#3a3a3c', '#1b1b1c'] },
  groups: [
    {
      specular: false,
      layers: [
        {
          path: [470, 582, 694].map((y) => rectPath(196, y, 632, 12, 6)).join(''),
          light: '#d3d1ca',
          dark: '#5f5f61',
          tintable: 0.4,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.35 },
      layers: [
        {
          // Wider than the tile, which cuts it to its own corners.
          path: 'M0 0H1024V318H0Z',
          light: ['#ffdc5e', '#f8bd1a'],
          dark: ['#f5c93f', '#d99a0b'],
          tintable: [1, 0.84],
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: grid(
            Array.from({ length: 13 }, (_, index) => 128 + index * 64),
            [358],
            (x, y) => circlePath(x, y, 7),
          ),
          light: '#bdbab0',
          dark: '#77777a',
          tintable: 0.46,
        },
      ],
    },
  ],
};

/** A picture of an evening in the mountains, over the whole tile. */
const photos: LayeredIcon = {
  ground: { light: ['#2f6fd6', '#ffc08a'], dark: ['#101f4d', '#8a4a5e'] },
  groups: [
    {
      shadow: { kind: 'chromatic', opacity: 0.7 },
      layers: [
        {
          path: circlePath(660, 398, 92),
          light: ['#fff6dc', '#ffdf9c'],
          dark: ['#fff1d6', '#f0c48c'],
          tintable: 1,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.25 },
      translucency: 0.1,
      layers: [
        {
          path: 'M0 700L218 486Q262 444 306 486L470 646L580 548Q622 512 664 548L1024 846V1024H0Z',
          light: ['#8c8fd0', '#6a62a8'],
          dark: ['#4d4f92', '#38335f'],
          tintable: [0.6, 0.44],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.4 },
      layers: [
        {
          path: 'M0 836Q180 690 372 724T700 742T1024 664V1024H0Z',
          light: ['#38447e', '#1b2350'],
          dark: ['#1d2550', '#0c1130'],
          tintable: [0.3, 0.2],
        },
      ],
    },
  ],
};

/** The dial. Its hands are not here: they go, and a picture does not. */
const clock: LayeredIcon = {
  ground: { light: GRAPHITE, dark: ['#2a2a2d', '#0e0e0f'] },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.5 },
      layers: [
        {
          path: circlePath(512, 512, 352),
          light: SILVER,
          dark: ['#1f1f21', '#151516'],
          tintable: [0.24, 0.14],
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: spin(12, (at) => linePath(around(CENTER, 284, at), around(CENTER, 318, at), 14)),
          light: '#2a2b2e',
          dark: '#e8e8ea',
          tintable: 0.9,
        },
        {
          path: spin(60, (at, index) =>
            index % 5 === 0 ? '' : linePath(around(CENTER, 304, at), around(CENTER, 318, at), 5),
          ),
          light: '#9b9da4',
          dark: '#77787d',
          tintable: 0.5,
        },
      ],
    },
  ],
};

/** An empty leaf: the day of today is written on it. */
const calendar: LayeredIcon = {
  ground: { light: ['#ffffff', '#f0f0f3'], dark: ['#3a3a3c', '#1b1b1c'] },
  groups: [],
};

/** The outline of a gear, its teeth narrower at the top. */
function gear(teeth: number, inner: number, outer: number): string {
  const step = 360 / teeth;
  const points = Array.from({ length: teeth }, (_, index) => index * step).flatMap((at) => [
    around(CENTER, inner, at - step * 0.3),
    around(CENTER, outer, at - step * 0.17),
    around(CENTER, outer, at + step * 0.17),
    around(CENTER, inner, at + step * 0.3),
  ]);
  return polygonPath(points, 7);
}

const settings: LayeredIcon = {
  ground: { light: ['#a9adb8', '#62666f'], dark: GRAPHITE },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.5 },
      layers: [
        {
          path: gear(30, 318, 350) + circlePath(512, 512, 268),
          evenOdd: true,
          light: ['#f3f4f7', '#c3c6ce'],
          dark: ['#c3c5cc', '#8c8f97'],
          tintable: [1, 0.8],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.5 },
      translucency: 0.1,
      layers: [
        {
          path: gear(20, 176, 204) + circlePath(512, 512, 118),
          evenOdd: true,
          light: ['#e2e4e9', '#b2b5be'],
          dark: ['#a5a8b0', '#74777f'],
          tintable: [0.74, 0.6],
        },
        {
          path: spin(3, (at) => linePath(around(CENTER, 200, at), around(CENTER, 280, at), 40)),
          light: ['#eceef2', '#bbbec6'],
          dark: ['#b4b6be', '#80838b'],
          tintable: [0.86, 0.7],
        },
      ],
    },
  ],
};

const launchpad: LayeredIcon = {
  ground: { light: ['#8d95a8', '#474d5e'], dark: ['#3b3f4b', '#181a20'] },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.35 },
      translucency: 0.2,
      layers: [
        {
          path: grid([252, 435, 618], [252, 435, 618], (x, y) => rectPath(x, y, 154, 154, 42)),
          light: ['#ffffff', '#d5dae6'],
          dark: ['#c9cedb', '#8b91a1'],
          tintable: [1, 0.74],
        },
      ],
    },
  ],
};

/** A dark tile with the sign that waits for a command, and the caret after it. */
const terminal: LayeredIcon = {
  ground: { light: ['#3b3f4a', '#15171c'], dark: ['#26282f', '#0b0c0f'] },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.45 },
      layers: [
        {
          path:
            linePath([288, 340], [452, 500], 72) +
            linePath([452, 500], [288, 660], 72) +
            circlePath(452, 500, 36),
          light: ['#ffffff', '#d4d8e2'],
          dark: ['#eceef4', '#b3b8c4'],
          tintable: [1, 0.8],
        },
      ],
    },
    {
      shadow: { kind: 'chromatic', opacity: 0.5 },
      layers: [
        {
          path: rectPath(520, 624, 232, 72, 36),
          light: ['#ffe066', '#ffb81c'],
          dark: ['#ffd84d', '#eba20c'],
          tintable: 1,
        },
      ],
    },
  ],
};

/** Original KazumiGX Weather icon: deep cerulean sky, radiant golden sun, and frosted cumulus cloud. */
const weather: LayeredIcon = {
  ground: { light: ['#185be0', '#63c5ff'], dark: ['#0a1d47', '#1e4e94'] },
  groups: [
    {
      shadow: { kind: 'chromatic', opacity: 0.85 },
      layers: [
        {
          // Radiant warm sun orb glowing behind the upper-right shoulder of the cloud.
          path: circlePath(658, 378, 152),
          light: ['#ffef66', '#ff960a'],
          dark: ['#ffe454', '#f58c08'],
          tintable: [0.36, 0.2],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.34 },
      translucency: 0.14,
      layers: [
        {
          // Exact tangent-joined 3-puff cumulus cloud with luminous frosted-glass rim and depth.
          path: 'M318 748A140 140 0 1 1 323.7 468.1A178 178 0 0 1 663.2 464.8A142 142 0 1 1 678 748H318Z',
          light: ['#ffffff', '#e3effc'],
          dark: ['#f4f8fe', '#bfd2e8'],
          tintable: [1, 0.88],
        },
      ],
    },
  ],
};

export const APP_ART: Readonly<Record<string, LayeredIcon>> = {
  launchpad,
  files,
  editor,
  notes,
  viewer,
  weather,
  calendar,
  calculator,
  clock,
  photos,
  terminal,
  settings,
};
