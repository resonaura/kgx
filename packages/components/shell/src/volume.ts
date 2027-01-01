/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { YuzuLogo } from './glyphs.js';

export type VolumeDesign =
  'system' | 'network' | 'YuzuOS' | 'macOS' | 'Windows' | 'Linux' | 'external';

const finishes = {
  gold: [
    '#edf860',
    '#ffdb08',
    '#ffb308',
    '#ffc415',
    '#e99e04',
    '#b37000',
    '#d79b00',
    '#b26900',
    '#f9ffae',
    '#905400',
  ],
  silver: [
    '#dadada',
    '#c6c6c6',
    '#a3a3a3',
    '#979797',
    '#858585',
    '#606060',
    '#a6a6a6',
    '#858585',
    '#ffffff',
    '#222222',
  ],
  aqua: [
    '#91e4f7',
    '#53c4e2',
    '#30a6c3',
    '#e6f4fa',
    '#d5dce1',
    '#247589',
    '#53b4cd',
    '#197c99',
    '#e7fcff',
    '#21758b',
  ],
  blue: [
    '#88daff',
    '#339aff',
    '#0070df',
    '#258efa',
    '#0665c6',
    '#00397c',
    '#1162bf',
    '#003c88',
    '#bdeeff',
    '#003470',
  ],
} as const;

/** A single etched silhouette. Never interpolate user-supplied volume labels into SVG. */
function engraving(design: VolumeDesign): string {
  if (design === 'YuzuOS' || design === 'system') {
    const {
      paths,
      circles,
    }: {
      paths: readonly { d: string }[];
      circles: readonly { cx: number; cy: number; r: number }[];
    } = YuzuLogo({ color: 'currentColor' }).props;
    return (
      '<g transform="scale(.0703125)">' +
      paths.map(({ d }) => '<path d="' + d + '"/>').join('') +
      circles
        .map(({ cx, cy, r }) => '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"/>')
        .join('') +
      '</g>'
    );
  }
  if (design === 'network')
    return '<g fill="none" stroke="#197f9b" stroke-opacity=".52" stroke-width="5"><circle cx="36" cy="36" r="32"/><ellipse cx="36" cy="36" rx="14" ry="32"/><path d="M4 36H68M9 18Q36 34 63 18M9 54Q36 38 63 54"/></g>';
  if (design === 'macOS')
    return '<path fill-rule="evenodd" d="M18 4H54Q61 4 61 11V56Q61 62 55 62H17Q11 62 11 56V11Q11 4 18 4ZM21 12Q18 12 18 15V38Q18 41 21 41H51Q54 41 54 38V15Q54 12 51 12ZM41 49H54V52H41ZM15 64h42v4H15ZM26 19h3v6h-3ZM42 19h3v6h-3ZM26 29Q36 35 46 29V32Q36 39 26 32Z"/>';
  if (design === 'Windows')
    return '<path d="M7 7h27v27H7ZM38 7h27v27H38ZM7 38h27v27H7ZM38 38h27v27H38Z"/>';
  if (design === 'Linux')
    return '<path fill-rule="evenodd" d="M36 2C25 2 21 9 21 21C21 30 10 37 9 51Q9 57 15 51L20 46C21 55 15 54 10 61Q5 68 19 68L30 67Q34 66 32 62H40Q38 66 42 67L53 68Q67 68 62 61C57 54 51 55 52 46L57 51Q63 57 63 51C62 37 51 30 51 21C51 9 47 2 36 2ZM24 46C24 38 30 35 30 28C23 24 24 12 30 12Q34 12 36 18Q38 12 42 12C48 12 49 24 42 28C42 35 48 38 48 46C48 61 24 61 24 46ZM29 24Q36 18 43 24Q36 33 29 24Z"/><ellipse cx="31" cy="19" rx="1.8" ry="2.7"/><ellipse cx="41" cy="19" rx="1.8" ry="2.7"/>';
  return '';
}

const body = 'M20 184V18C20 8 27 2 37 2H163C173 2 180 8 180 18V184Z';
const base =
  'M20 186C20 179 27 174 37 174H163C173 174 180 179 180 186C180 193 173 198 163 198H37C27 198 20 193 20 186Z';
const cache = new Map<VolumeDesign, string>();

/** The firmware and desktop lower the same scalable volume component. */
export function volumeSvg(design: VolumeDesign): string {
  const cached = cache.get(design);
  if (cached) return cached;
  const [top, mid, bottom, lip, front, shade, light, ink, shine, rim] =
    finishes[
      design === 'network'
        ? 'aqua'
        : design === 'YuzuOS'
          ? 'gold'
          : design === 'Windows'
            ? 'blue'
            : 'silver'
    ];
  const stamp = engraving(design);
  const edge = [
    [0, rim, 0.64],
    [0.009, shine, 0.4],
    [0.017, shine, 0.86],
    [0.029, shine, 0.38],
    [0.043, shade, 0.29],
    [0.065, shade, 0.1],
    [0.107, shade, 0],
  ] as const;
  const stop = (offset: number, color: string, opacity = 1) =>
    '<stop offset="' + offset + '" stop-color="' + color + '" stop-opacity="' + opacity + '"/>';
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200"><defs>' +
    '<radialGradient id="face" cx=".5" cy=".03" r="1" fx=".5" fy="0">' +
    stop(0, top) +
    stop(0.5, mid) +
    stop(1, bottom) +
    '</radialGradient>' +
    '<linearGradient id="edge">' +
    edge.map(([x, c, a]) => stop(x, c, a)).join('') +
    [...edge]
      .reverse()
      .map(([x, c, a]) => stop(1 - x, c, a))
      .join('') +
    '</linearGradient>' +
    '<linearGradient id="foot" x2="0" y2="1">' +
    stop(0, lip) +
    stop(0.12, front) +
    stop(1, shade) +
    '</linearGradient>' +
    '<linearGradient id="etch" gradientUnits="userSpaceOnUse" x2="0" y2="72">' +
    stop(0, light) +
    stop(1, ink) +
    '</linearGradient></defs>' +
    '<path d="' +
    body +
    '" fill="url(#face)"/><path d="' +
    body +
    '" fill="url(#edge)" stroke="' +
    shine +
    '" stroke-opacity=".62"/>' +
    '<path d="' +
    base +
    '" transform="translate(0 -1)" fill="none" stroke="' +
    shine +
    '" stroke-opacity=".8" stroke-width="1.5"/>' +
    '<path d="' +
    base +
    '" fill="url(#foot)" stroke="' +
    rim +
    '" stroke-width=".85"/>' +
    '<g transform="translate(64 51.3)" fill="' +
    shine +
    '" opacity=".43">' +
    stamp +
    '</g><g transform="translate(64 50)" fill="url(#etch)">' +
    stamp +
    '</g></svg>';
  cache.set(design, svg);
  return svg;
}
