/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  appIconContourRadius,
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

const COLUMNS = [392, 512, 632] as const;
const ROWS = [500, 620, 740] as const;
const key = (x: number, y: number): string => circlePath(x, y, 41);

/** A pocket calculator: a display and three rows of three round keys, the last ones in orange. */
const calculator: LayeredIcon = {
  ground: { light: ['#f0f0f1', '#c3c4c7'], dark: ['#2f3034', '#121214'] },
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
/** Keep the marks on an inset squircle matching the icon tile. */
const clockMark = (at: number, length: number, width: number): string => {
  const outer = appIconContourRadius((at * Math.PI) / 180, 48);
  return linePath(around(CENTER, outer - length, at), around(CENTER, outer, at), width);
};

/** The dial. Its hands are not here: they go, and a picture does not. */
const clock: LayeredIcon = {
  ground: { light: ['#fcfcfc', '#f4f4f4'], dark: ['#2a2a2d', '#0e0e0f'] },
  groups: [
    {
      specular: false,
      layers: [
        {
          path: spin(12, (at, index) => clockMark(at, index % 3 === 0 ? 60 : 114, 12)),
          light: '#2a2b2e',
          dark: '#e8e8ea',
          tintable: 0.9,
        },
        {
          path: spin(60, (at, index) => (index % 5 === 0 ? '' : clockMark(at, 41, 7))),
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
          path: gear(30, 330, 366) + circlePath(512, 512, 284),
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
          path: gear(20, 192, 220) + circlePath(512, 512, 130),
          evenOdd: true,
          light: ['#a2a4aa', '#777980'],
          dark: ['#a5a8b0', '#74777f'],
          tintable: [0.74, 0.6],
        },
        {
          path: spin(3, (at) => linePath(CENTER, around(CENTER, 300, at + 90), 56)),
          light: ['#eceef2', '#bbbec6'],
          dark: ['#b4b6be', '#80838b'],
          tintable: [0.86, 0.7],
        },
        { path: circlePath(512, 512, 28), light: '#696b71', dark: '#35373b', tintable: 0.4 },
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

// A dark terminal tile with a small prompt in the upper left.
const terminal: LayeredIcon = {
  ground: { light: ['#242426', '#09090a'], dark: ['#202022', '#080809'] },
  groups: [
    {
      layers: [
        {
          path:
            linePath([205, 225], [365, 325], 34) +
            linePath([365, 325], [205, 425], 34) +
            circlePath(365, 325, 17) +
            rectPath(405, 482, 205, 32, 3),
          light: ['#ffffff', '#f1f3f7'],
          dark: ['#f4f5f9', '#d9dce4'],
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

/** Font Book–inspired specimen book tile with warm ivory/slate pages, bookmark ribbon, and bold Aa glyph. */
const fonts: LayeredIcon = {
  ground: { light: ['#f6f5f0', '#dcd9cf'], dark: ['#2e2f36', '#141519'] },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.28 },
      layers: [
        {
          path: 'M712 0H816V336L764 282L712 336Z',
          light: ['#f25c54', '#d63230'],
          dark: ['#f46b62', '#c82d2b'],
          tintable: [0.95, 0.72],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.22 },
      layers: [
        {
          // Sculpted geometric uppercase A + lowercase a specimen composition.
          path:
            'M216 742L376 314H462L622 742H536L498 634H340L302 742H216ZM364 562H474L419 404L364 562Z' +
            'M744 742V698C722 728 686 748 640 748C572 748 524 704 524 644C524 578 576 542 664 534L738 526V508C738 470 712 446 668 446C628 446 602 464 592 492L530 474C548 416 600 382 674 382C762 382 814 428 814 510V742H744ZM738 584L674 590C624 596 598 614 598 644C598 674 622 692 658 692C706 692 738 660 738 612V584Z',
          light: ['#1d1e22', '#353740'],
          dark: ['#ffffff', '#d7dce6'],
          tintable: [0.9, 0.72],
        },
      ],
    },
  ],
};

/** Tapered macOS-style mesh wastebasket (empty). */
const trashEmpty: LayeredIcon = {
  ground: { light: ['#eef0f5', '#cfd4de'], dark: ['#33363e', '#1a1c21'] },
  unframed: true,
  viewBox: [80, 80, 864, 864],
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.34 },
      translucency: 0.16,
      layers: [
        {
          path: 'M234 256H790L730 824Q724 872 678 880H346Q300 872 294 824Z',
          light: ['#a9afb8', '#f2f4f6'],
          dark: ['#777e88', '#d8dce1'],
          monochrome: {
            light: ['#a8aeb7', '#f2f4f7'],
            dark: ['#141619', '#41454a'],
            lightOpacity: 0.52,
            darkOpacity: 0.8,
          },
          tintable: [0.85, 0.6],
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: 'M222 256Q222 222 256 222H768Q802 222 802 256Q802 290 768 290H256Q222 290 222 256Z',
          light: ['#7d8997', '#929eab'],
          dark: ['#687584', '#8793a2'],
          monochrome: {
            light: ['#85919e', '#a4afba'],
            dark: ['#191a1d', '#292a2e'],
            lightOpacity: 0.55,
            darkOpacity: 0.85,
          },
          tintable: [0.85, 0.6],
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: 'M210 256Q210 210 256 210H768Q814 210 814 256Q814 302 768 302H256Q210 302 210 256Z M222 256Q222 222 256 222H768Q802 222 802 256Q802 290 768 290H256Q222 290 222 256Z',
          evenOdd: true,

          light: ['#ffffff', '#d2d6dc'],
          dark: ['#e6e9ec', '#a9afb7'],
          monochrome: {
            light: ['#ffffff', '#9da4ab'],
            dark: ['#777b80', '#33363a'],
            lightOpacity: 0.8,
            darkOpacity: 0.8,
          },
          tintable: [0.5, 0.35],
        },
      ],
    },
  ],
};

/** Tapered macOS-style mesh wastebasket filled with folded paper sheets. */
const trashFull: LayeredIcon = {
  ground: { light: ['#eef0f5', '#cfd4de'], dark: ['#33363e', '#1a1c21'] },
  unframed: true,
  viewBox: [80, 80, 864, 864],
  groups: [
    trashEmpty.groups[1]!,
    {
      shadow: { kind: 'neutral', opacity: 0.28 },
      layers: [
        {
          // Crumpled white & cream papers peeking out of the top rim.
          path: 'M286 270L348 156L476 196L558 134L684 188L746 270Z',
          light: ['#ffffff', '#e7ebf3'],
          dark: ['#eceff5', '#c1c7d4'],
          tintable: [1, 0.82],
        },
        {
          path: 'M304 255L334 174L405 190L432 252Z',
          light: ['#f0a9a0', '#bd6c71'],
          dark: ['#d9908d', '#a35b64'],
          tintable: [0.8, 0.55],
        },
        {
          path: 'M443 236L554 145L607 177L569 254Z',
          light: ['#fffef9', '#d9dde3'],
          dark: ['#e8ebf0', '#b9c0ca'],
          tintable: [1, 0.72],
        },
        {
          path: 'M576 252L663 178L710 211L734 270Z',
          light: ['#b9d5e7', '#7aaccb'],
          dark: ['#95b8d1', '#658eae'],
          tintable: [0.78, 0.52],
        },
      ],
    },
    trashEmpty.groups[0]!,
    trashEmpty.groups[2]!,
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
  fonts,
  terminal,
  settings,
  'trash-empty': trashEmpty,
  'trash-full': trashFull,
};
