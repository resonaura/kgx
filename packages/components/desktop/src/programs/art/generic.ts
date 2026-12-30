/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { circlePath, linePath, type IconLayer, type LayeredIcon } from '@kgx/icons';

const FAR = 90;
const END = 1024 - FAR;
const SLANT = 178;

/** A ring as thin as the lines. */
const ring = (radius: number, width: number): string =>
  circlePath(512, 512, radius + width / 2) + circlePath(512, 512, radius - width / 2);

const line = (path: string, opacity: number): IconLayer => ({
  path,
  evenOdd: true,
  light: '#5f7f9c',
  dark: '#8fb4d6',
  tintable: 1,
  opacity,
});

const cross = (at: number, width: number): string =>
  linePath([at, FAR], [at, END], width) + linePath([FAR, at], [END, at], width);

/**
 * The sheet that icons are drawn on, with its lines and circles: what a program has that brings no
 * icon of its own.
 */
export const generic: LayeredIcon = {
  ground: { light: ['#f7fafc', '#dce6ee'], dark: ['#33404d', '#171d24'] },
  groups: [
    {
      layers: [
        ...[204, 358, 666, 820].map((at) => line(cross(at, 7), 0.32)),
        line(cross(512, 9), 0.6),
        line(linePath([SLANT, SLANT], [1024 - SLANT, 1024 - SLANT], 7), 0.4),
        line(linePath([1024 - SLANT, SLANT], [SLANT, 1024 - SLANT], 7), 0.4),
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.14 },
      layers: [line(ring(330, 16), 0.8), line(ring(208, 16), 0.9), line(ring(96, 16), 1)],
    },
  ],
};
