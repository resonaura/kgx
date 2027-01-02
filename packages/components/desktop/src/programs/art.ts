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
import { apps, launchpad } from './art/apps.js';
import { colorsync, magnifier, meter } from './art/colors.js';
import { mail, reminders, shortcuts, stickies } from './art/daily.js';
import { audio, monitor, stocks, voice } from './art/lines.js';
import { fonts } from './art/fonts.js';
import { generic } from './art/generic.js';
import { photos } from './art/photos.js';
import { console, disk, print, sysinfo, voiceover } from './art/tools.js';
import { vivid } from './art/vivid.js';
import { editor } from './editor/icon.js';
import { appStoreIcon } from './app-store/icon.js';
import { locatorIcon } from './locator/icon.js';
import { mapsIcon } from './maps/icon.js';
import { messagesIcon } from './messages/icon.js';
import { cinemaIcon } from './movies/icon.js';
import { musicIcon } from './music/icon.js';
import { phoneMirrorIcon } from './phone-mirror/icon.js';
import { viewer } from './viewer/icon.js';

/** Icons of our own for the programs of the shell, in layers: every theme comes from these. */

const CENTER = [512, 512] as const;
const WHITE = '#ffffff';
const GRAPHITE: IconPaint = ['#3a3b40', '#141416'];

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
          path: [508, 737].map((y) => rectPath(168, y, 688, 18, 9)).join(''),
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
          path: 'M0 0H1024V283H0Z',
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
            Array.from({ length: 15 }, (_, index) => 113 + index * 57),
            [317],
            (x, y) => circlePath(x, y, 10),
          ),
          light: '#bdbab0',
          dark: '#77777a',
          tintable: 0.46,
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

/** The sign that a shell waits with, one outline so that the light runs around it once. */
const PROMPT = polygonPath(
  [
    [229, 245],
    [393, 328],
    [393, 372],
    [229, 455],
    [229, 409],
    [336, 350],
    [229, 291],
  ],
  8,
);

/** A dark tile with a prompt of glass, and the place to write at. */
const terminal: LayeredIcon = {
  ground: { light: ['#313132', '#0c0c0d'], dark: ['#2c2c2d', '#0a0a0b'] },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.6 },
      glass: { zoom: 1, rimZoom: 1, bevel: 8 },
      layers: [
        {
          path: PROMPT,
          run: [0, 246, 0, 458],
          light: ['#ffffff', '#e4e6ec'],
          tintable: [0.94, 0.7],
          opacity: 0.94,
        },
        {
          path: rectPath(420, 495, 192, 32, 8),
          run: [0, 495, 0, 527],
          light: ['#c4c5c9', '#a2a4a9'],
          tintable: [0.7, 0.56],
          opacity: 0.94,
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

const yuzuShell: LayeredIcon = {
  ground: { light: ['#3478f6', '#1b47b8'], dark: ['#2452b8', '#0e2256'] },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.45 },
      layers: [
        {
          path: circlePath(512, 512, 316) + circlePath(512, 512, 212),
          evenOdd: true,
          light: ['#ffffff', '#dbe9ff'],
          dark: ['#f2f7ff', '#a8c6ff'],
          tintable: [1, 0.85],
        },
        {
          path: circlePath(512, 512, 118),
          light: ['#ffcf40', '#f59e0b'],
          dark: ['#fbbf24', '#d97706'],
          tintable: [0.92, 0.72],
        },
      ],
    },
  ],
};

const ART: Readonly<Record<string, LayeredIcon>> = {
  'yuzuos-shell': yuzuShell,
  apps,
  generic,
  launchpad,
  files,
  editor,
  notes,
  viewer,
  weather,
  locator: locatorIcon,
  maps: mapsIcon,
  calendar,
  calculator,
  clock,
  photos,
  fonts,
  terminal,
  audio,
  monitor,
  settings,
  mail,
  messages: messagesIcon,
  'app-store': appStoreIcon,
  cinema: cinemaIcon,
  music: musicIcon,
  'phone-mirror': phoneMirrorIcon,
  reminders,
  voice,
  stocks,
  stickies,
  shortcuts,
  disk,
  print,
  console,
  sysinfo,
  colorsync,
  meter,
  magnifier,
  voiceover,
};

/** What the programs of the system look like. */
export const APP_ART: Readonly<Record<string, LayeredIcon>> = Object.fromEntries(
  // The green of the monitor glows already.
  Object.entries(ART).map(([id, icon]) => [id, icon === monitor ? icon : vivid(icon)]),
);
