/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  around,
  circlePath,
  hue,
  linePath,
  mixHex,
  type IconHue,
  type LayeredIcon,
} from '@kgx/icons';
import { PAPER } from './ground.js';

const MIDDLE = [512, 512] as const;
/** Clockwise from the top. */
const HUES: readonly IconHue[] = [
  'orange',
  'coral',
  'magenta',
  'violet',
  'blue',
  'cyan',
  'green',
  'citrus',
];
const PETALS = HUES.map((name, index) => {
  const next = HUES[(index + 1) % HUES.length] ?? name;
  const middle = around(MIDDLE, 196, index * 45);
  return {
    name,
    middle,
    path: linePath(around(MIDDLE, 136, index * 45), around(MIDDLE, 256, index * 45), 168),
    /** Two sheets of coloured glass on each other let less light through than one. */
    both: mixHex(mixHex(hue(name), hue(next), 0.5), hue(name, -0.5), 0.42),
  };
});

/** Our own: a wheel of eight petals of coloured glass. */
export const photos: LayeredIcon = {
  ground: PAPER,
  groups: [
    {
      specular: false,
      layers: PETALS.map(({ name, middle: [x, y] }) => ({
        path: circlePath(x, y + 22, 160),
        light: hue(name),
        tintable: 0.2,
        glow: [x, y + 22, 160] as const,
        fade: 0,
        opacity: 0.2,
        fine: true,
      })),
    },
    ...([0, 1] as const).map((rest) => ({
      // The first four have nothing below them that glass could bend.
      glass: { zoom: rest === 0 ? 1 : 1.08, rimZoom: rest === 0 ? 1 : 0.9, bevel: 28 },
      layers: PETALS.filter((_, index) => index % 2 === rest).map(({ name, path, middle }) => ({
        path,
        middle,
        run: [middle[0], middle[1] - 136, middle[0], middle[1] + 136] as const,
        light: [hue(name, 0.12), hue(name, -0.02)] as const,
        tintable: [0.62, 0.42] as const,
        opacity: 0.92,
      })),
    })),
    {
      layers: PETALS.map(({ path, name, both }, index) => ({
        path,
        within: PETALS[(index + 1) % PETALS.length]?.path ?? path,
        light: [mixHex(both, hue(name), 0.2), both] as const,
        tintable: [1, 0.84] as const,
        opacity: 0.72,
      })),
    },
  ],
};
