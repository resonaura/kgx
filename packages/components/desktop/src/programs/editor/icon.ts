/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { circlePath, rectPath, type LayeredIcon } from '@kgx/icons';

type Point = readonly [number, number];

const fmt = (value: number): string => String(Math.round(value * 10) / 10);

interface FountainPenPaths {
  readonly nib: string;
  readonly grip: string;
  readonly collars: string;
  readonly barrel: string;
}

/** Builds a precision-tapered fountain pen centered along `angleDeg` from its nib `tip`. */
function buildFountainPen(tip: Point, angleDeg: number): FountainPenPaths {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const pt = (u: number, v: number): string =>
    `${fmt(tip[0] + u * cos - v * sin)} ${fmt(tip[1] + u * sin + v * cos)}`;
  const at = (u: number, v: number): Point => [
    tip[0] + u * cos - v * sin,
    tip[1] + u * sin + v * cos,
  ];

  // Sculpted split fountain nib with ink slit and circular breather hole cut via evenOdd.
  const nibOutline =
    `M${pt(0, 0)}` +
    `C${pt(33, -11)} ${pt(70, -29)} ${pt(98, -36)}` +
    `C${pt(116, -40)} ${pt(133, -31)} ${pt(146, -24)}` +
    `L${pt(146, 24)}` +
    `C${pt(133, 31)} ${pt(116, 40)} ${pt(98, 36)}` +
    `C${pt(70, 29)} ${pt(33, 11)} ${pt(0, 0)}Z`;

  const breather = at(78, 0);
  const nib =
    nibOutline +
    circlePath(breather[0], breather[1], 10) +
    `M${pt(9, -2)}L${pt(74, -3)}L${pt(74, 3)}L${pt(9, 2)}Z`;

  // Concave tapered grip section meeting the collar band.
  const grip =
    `M${pt(138, -25)}` +
    `C${pt(168, -27)} ${pt(198, -31)} ${pt(230, -37)}` +
    `L${pt(230, 37)}` +
    `C${pt(198, 31)} ${pt(168, 27)} ${pt(138, 25)}Z`;

  // Twin machined metallic cap-band collar rings.
  const collars =
    `M${pt(222, -38)}L${pt(252, -41.5)}L${pt(252, 41.5)}L${pt(222, 38)}Z` +
    `M${pt(263, -42.5)}L${pt(274, -43.5)}L${pt(274, 43.5)}L${pt(263, 42.5)}Z`;

  // Tapered executive resin barrel terminating in a smooth rounded finial.
  const barrel =
    `M${pt(246, -41.5)}` +
    `C${pt(358, -50)} ${pt(500, -47)} ${pt(600, -35)}` +
    `C${pt(625, -31)} ${pt(640, -16)} ${pt(640, 0)}` +
    `C${pt(640, 16)} ${pt(625, 31)} ${pt(600, 35)}` +
    `C${pt(500, 47)} ${pt(358, 50)} ${pt(246, 41.5)}Z`;

  return { nib, grip, collars, barrel };
}

// Symmetrically centered on the 1024×1024 canvas ([286, 738] -> [738.5, 285.5]).
const PEN = buildFountainPen([286, 738], -45);

// Fine editorial ruled lines with generous breathing margins matching the shell's icon grid.
const RULED_LINES = [248, 336, 424, 512, 600, 688, 776]
  .map((y) => rectPath(184, y, 656, 8.5, 4.25))
  .join('');

/** Original KazumiGX Editor icon: archival ruled stationery beneath a tapered fountain pen. */
export const editor: LayeredIcon = {
  ground: { light: ['#fffefb', '#ece8de'], dark: ['#2a2a2e', '#131417'] },
  groups: [
    // Crisp ruled stationery lines and delicate inset margin hairline directly on the tile ground.
    {
      specular: false,
      layers: [
        {
          path: RULED_LINES,
          light: '#ccc8bd',
          dark: '#4a4c54',
          tintable: 0.28,
        },
        {
          path: rectPath(246, 206, 5.5, 612, 2.75),
          light: '#df9e9e',
          dark: '#6e3f44',
          tintable: 0.14,
          opacity: 0.68,
        },
      ],
    },
    // Executive obsidian fountain pen with brushed champagne-gold collar rings and pierced nib.
    {
      shadow: { kind: 'neutral', opacity: 0.54 },
      layers: [
        {
          path: PEN.grip,
          light: ['#3d4048', '#1c1e23'],
          dark: ['#686e7e', '#323742'],
          tintable: [0.46, 0.3],
        },
        {
          path: PEN.barrel,
          light: ['#2f323a', '#111317'],
          dark: ['#5c6170', '#272b34'],
          tintable: [0.58, 0.36],
        },
        {
          path: PEN.collars,
          light: ['#fae5b4', '#b88b35'],
          dark: ['#f7df9e', '#b3842e'],
          tintable: [0.96, 0.78],
        },
        {
          path: PEN.nib,
          evenOdd: true,
          light: ['#fdf0cb', '#c4963f'],
          dark: ['#faeab8', '#b88a34'],
          tintable: [1, 0.84],
        },
      ],
    },
  ],
};
