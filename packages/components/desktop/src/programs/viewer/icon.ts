/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { circlePath, linePath, type LayeredIcon } from '@kgx/icons';

type Point = readonly [number, number];

const fmt = (value: number): string => String(Math.round(value * 10) / 10);

const rotatePoint = ([x, y]: Point, [cx, cy]: Point, degrees: number): Point => {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - cx;
  const dy = y - cy;
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
};

/** Exact rounded rectangle rotated around its center using circular corner arcs. */
const rotatedRoundRect = (
  cx: number,
  cy: number,
  width: number,
  height: number,
  radius: number,
  degrees: number,
): string => {
  const hw = width / 2;
  const hh = height / 2;
  const rad = Math.min(radius, hw, hh);
  const p = (lx: number, ly: number): string => {
    const [x, y] = rotatePoint([cx + lx, cy + ly], [cx, cy], degrees);
    return `${fmt(x)} ${fmt(y)}`;
  };
  return (
    `M${p(-hw + rad, -hh)}` +
    `L${p(hw - rad, -hh)}A${fmt(rad)} ${fmt(rad)} 0 0 1 ${p(hw, -hh + rad)}` +
    `L${p(hw, hh - rad)}A${fmt(rad)} ${fmt(rad)} 0 0 1 ${p(hw - rad, hh)}` +
    `L${p(-hw + rad, hh)}A${fmt(rad)} ${fmt(rad)} 0 0 1 ${p(-hw, hh - rad)}` +
    `L${p(-hw, -hh + rad)}A${fmt(rad)} ${fmt(rad)} 0 0 1 ${p(-hw + rad, -hh)}Z`
  );
};

// Optically centered tilted photographic print with generous safe-zone spacing around the tile.
const PRINT_CENTER: Point = [476, 494];
const PRINT_TILT = -6;
const PRINT_INNER_W = 446;
const PRINT_INNER_H = 430;
const PRINT_INNER_R = 22;
const PRINT_INNER_Y = -18;

const toPrint = (lx: number, ly: number): string => {
  const [x, y] = rotatePoint(
    [PRINT_CENTER[0] + lx, PRINT_CENTER[1] + ly],
    PRINT_CENTER,
    PRINT_TILT,
  );
  return `${fmt(x)} ${fmt(y)}`;
};

const HW = PRINT_INNER_W / 2;
const HH = PRINT_INNER_H / 2;
const BOT = PRINT_INNER_Y + HH;

const PHOTO_OUTER = rotatedRoundRect(PRINT_CENTER[0], PRINT_CENTER[1], 516, 544, 48, PRINT_TILT);
const PHOTO_INNER = rotatedRoundRect(
  PRINT_CENTER[0],
  PRINT_CENTER[1] + PRINT_INNER_Y,
  PRINT_INNER_W,
  PRINT_INNER_H,
  PRINT_INNER_R,
  PRINT_TILT,
);

const PHOTO_BOTTOM_CLIP =
  `L${toPrint(HW, BOT - PRINT_INNER_R)}` +
  `A${fmt(PRINT_INNER_R)} ${fmt(PRINT_INNER_R)} 0 0 1 ${toPrint(HW - PRINT_INNER_R, BOT)}` +
  `L${toPrint(-HW + PRINT_INNER_R, BOT)}` +
  `A${fmt(PRINT_INNER_R)} ${fmt(PRINT_INNER_R)} 0 0 1 ${toPrint(-HW, BOT - PRINT_INNER_R)}Z`;

// Sculptural coastal massif sloping gracefully toward open water on the right.
const PHOTO_HEADLAND =
  `M${toPrint(-HW, PRINT_INNER_Y - HH * 0.04)}` +
  `C${toPrint(-HW * 0.62, PRINT_INNER_Y - HH * 0.34)} ${toPrint(-HW * 0.24, PRINT_INNER_Y - HH * 0.28)} ${toPrint(HW * 0.06, PRINT_INNER_Y + HH * 0.02)}` +
  `C${toPrint(HW * 0.34, PRINT_INNER_Y + HH * 0.26)} ${toPrint(HW * 0.66, PRINT_INNER_Y - HH * 0.14)} ${toPrint(HW, PRINT_INNER_Y - HH * 0.02)}` +
  PHOTO_BOTTOM_CLIP;

// Sunlit turquoise bay sweep visible both left of the loupe and through the optical lens.
const PHOTO_BAY =
  `M${toPrint(-HW, PRINT_INNER_Y + HH * 0.36)}` +
  `C${toPrint(-HW * 0.44, PRINT_INNER_Y + HH * 0.22)} ${toPrint(HW * 0.06, PRINT_INNER_Y + HH * 0.44)} ${toPrint(HW * 0.5, PRINT_INNER_Y + HH * 0.3)}` +
  `C${toPrint(HW * 0.76, PRINT_INNER_Y + HH * 0.22)} ${toPrint(HW * 0.9, PRINT_INNER_Y + HH * 0.26)} ${toPrint(HW, PRINT_INNER_Y + HH * 0.3)}` +
  PHOTO_BOTTOM_CLIP;

// Deep oceanic foreground swell anchoring the bottom edge of the print.
const PHOTO_SEA =
  `M${toPrint(-HW, PRINT_INNER_Y + HH * 0.66)}` +
  `C${toPrint(-HW * 0.32, PRINT_INNER_Y + HH * 0.54)} ${toPrint(HW * 0.24, PRINT_INNER_Y + HH * 0.74)} ${toPrint(HW, PRINT_INNER_Y + HH * 0.56)}` +
  PHOTO_BOTTOM_CLIP;

// Precision machined optical loupe seated cleanly inside the icon safe zone.
const LOUPE_X = 568;
const LOUPE_Y = 542;
const LOUPE_OUTER_R = 164;
const LOUPE_INNER_R = 126;
export { LOUPE_X, LOUPE_Y, LOUPE_INNER_R };

const alongHandle = (distance: number): Point => [
  LOUPE_X + distance * Math.SQRT1_2,
  LOUPE_Y + distance * Math.SQRT1_2,
];

/** Original KazumiGX Viewer icon: tilted coastal photographic print beneath a machined optical loupe. */
export const viewer: LayeredIcon = {
  ground: { light: ['#2d82e6', '#0c45b5'], dark: ['#0e2142', '#060f21'] },
  groups: [
    // Atmospheric coastal photograph inside the print; monotonic glass opacity keeps Clear clean.
    {
      specular: false,
      layers: [
        {
          path: PHOTO_INNER,
          light: ['#2375d6', '#b8e8fa'],
          dark: ['#112f66', '#3a7bb8'],
          tintable: [0.04, 0.02],
        },
        {
          path: PHOTO_HEADLAND,
          light: ['#3b6ea6', '#21487a'],
          dark: ['#264f85', '#132d54'],
          tintable: [0.22, 0.14],
        },
        {
          path: PHOTO_BAY,
          light: ['#1aa5c7', '#0d6394'],
          dark: ['#187da1', '#0c466e'],
          tintable: [0.34, 0.22],
        },
        {
          path: PHOTO_SEA,
          light: ['#0e386b', '#061a3b'],
          dark: ['#0b264d', '#041126'],
          tintable: [0.46, 0.3],
        },
      ],
    },
    // Hollow photographic print border (evenOdd keeps the image window transparent in Clear mode).
    {
      shadow: { kind: 'neutral', opacity: 0.44 },
      translucency: 0.06,
      layers: [
        {
          path: PHOTO_OUTER + PHOTO_INNER,
          evenOdd: true,
          light: ['#ffffff', '#e8edf5'],
          dark: ['#8c9bb5', '#49566e'],
          tintable: [0.7, 0.5],
        },
      ],
    },
    // Subtle optical crystal veil with smooth vertical falloff inside the lens aperture.
    {
      specular: false,
      translucency: 0.94,
      layers: [
        {
          path: circlePath(LOUPE_X, LOUPE_Y, LOUPE_INNER_R + 1),
          light: ['#ffffff', '#94cef5'],
          dark: ['#d8eeff', '#2b67b5'],
          tintable: [0.26, 0.02],
          opacity: 0.3,
        },
      ],
    },
    // Brushed metallic ferrule and matte anodized grip handle.
    {
      shadow: { kind: 'neutral', opacity: 0.54 },
      layers: [
        {
          path: linePath(alongHandle(LOUPE_OUTER_R - 8), alongHandle(LOUPE_OUTER_R + 36), 34),
          light: ['#eef2f8', '#8e98ab'],
          dark: ['#d2dae8', '#737d91'],
          tintable: [0.76, 0.56],
        },
        {
          path: linePath(alongHandle(LOUPE_OUTER_R + 30), alongHandle(LOUPE_OUTER_R + 140), 50),
          light: ['#353942', '#111318'],
          dark: ['#555c6b', '#1c1f28'],
          tintable: [0.5, 0.32],
        },
      ],
    },
    // Precision-machined aluminum bezel ring with recessed inner lens seating lip.
    {
      shadow: { kind: 'neutral', opacity: 0.58 },
      translucency: 0.06,
      layers: [
        {
          path:
            circlePath(LOUPE_X, LOUPE_Y, LOUPE_OUTER_R) +
            circlePath(LOUPE_X, LOUPE_Y, LOUPE_INNER_R),
          evenOdd: true,
          light: ['#ffffff', '#b4bfcf'],
          dark: ['#f4f7fc', '#909db3'],
          tintable: [1, 0.84],
        },
        {
          path:
            circlePath(LOUPE_X, LOUPE_Y, LOUPE_INNER_R + 5) +
            circlePath(LOUPE_X, LOUPE_Y, LOUPE_INNER_R - 1),
          evenOdd: true,
          light: ['#8896ab', '#404b5e'],
          dark: ['#637087', '#1d2433'],
          tintable: [0.28, 0.16],
          opacity: 0.5,
        },
      ],
    },
  ],
};
