/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { around, circlePath, type LayeredIcon } from '@kgx/icons';

const CENTER = [512, 512] as const;
const DISC = 404;

const ring = (outer: number, inner: number): string =>
  circlePath(512, 512, outer) + circlePath(512, 512, inner);

/** A slice of the disc that opens upwards, `wide` degrees from side to side, from the ring out. */
function slice(from: number, to: number, wide: number): string {
  const point = (radius: number, angle: number): string =>
    around(CENTER, radius, angle)
      .map((value) => value.toFixed(1))
      .join(' ');
  const half = wide / 2;
  return `M${point(from, -half)}L${point(to, -half)}A${to} ${to} 0 0 1 ${point(to, half)}L${point(from, half)}Z`;
}

/** A field with a circle of distance on it, the way somebody looks, and the one who looks. */
export const locatorIcon: LayeredIcon = {
  ground: { light: ['#ffffff', '#dde1e7'], dark: ['#2c3036', '#0c0e11'] },
  groups: [
    {
      shadow: { kind: 'neutral', opacity: 0.32 },
      layers: [
        {
          path: circlePath(512, 512, DISC),
          run: [512, 108, 512, 916],
          light: ['#6fe58a', '#12a546'],
          dark: ['#48cf6c', '#0b8138'],
          tintable: [0.5, 0.3],
        },
        {
          path: ring(258, 243),
          evenOdd: true,
          light: '#d5ffdd',
          dark: '#b5f5c4',
          tintable: 0.8,
          opacity: 0.62,
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: slice(112, DISC, 62),
          run: [512, 108, 512, 512],
          light: ['#2ce9d6', '#0070ff'],
          dark: ['#45d8d2', '#0a6fe6'],
          tintable: [0.95, 0.62],
          opacity: 0.94,
        },
      ],
    },
    {
      specular: false,
      layers: [
        {
          path: circlePath(512, 512, 84),
          run: [512, 434, 512, 590],
          light: ['#2f9bff', '#0068f0'],
          dark: ['#2a92f5', '#0060dc'],
          tintable: [0.34, 0.22],
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.6 },
      layers: [
        {
          path: ring(124, 80),
          evenOdd: true,
          light: ['#ffffff', '#eef2f7'],
          dark: ['#ffffff', '#e2e8ef'],
          tintable: [1, 0.94],
        },
      ],
    },
  ],
};
