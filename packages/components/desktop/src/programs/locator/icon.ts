/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { around, circlePath, type LayeredIcon } from '@kgx/icons';

const CENTER = [512, 512] as const;

function ringPath(outer: number, inner: number): string {
  return circlePath(512, 512, outer) + circlePath(512, 512, inner);
}

/** 90-degree radar sweep wedge anchored at top (-135° to -45° in clock degrees: 315° to 45°). */
function topRadarWedge(radius: number): string {
  const [lx, ly] = around(CENTER, radius, -45);
  const [rx, ry] = around(CENTER, radius, 45);
  return `M512 512L${lx.toFixed(1)} ${ly.toFixed(1)}A${radius} ${radius} 0 0 1 ${rx.toFixed(1)} ${ry.toFixed(1)}Z`;
}

/**
 * Custom Liquid Glass Locator app icon:
 * - Dark graphite squircle base matching YuzuOS dark system icons
 * - Concentric dark-silver/graphite radar rings
 * - Luminous top 90° radar sweep wedge with subtle glass refraction
 * - Crisp glowing white center ring
 */
export const locatorIcon: LayeredIcon = {
  ground: { light: ['#31363d', '#111418'], dark: ['#24282e', '#090b0e'] },
  groups: [
    {
      specular: false,
      layers: [
        {
          // Subtle inner radar dish recess glow.
          path: circlePath(512, 512, 412),
          glow: [512, 512, 412],
          fade: 0,
          light: '#2d3b42',
          dark: '#1f2d34',
          tintable: 0.35,
          opacity: 0.45,
        },
        {
          // Outer concentric graphite-silver radar rings.
          path: ringPath(406, 392) + ringPath(306, 292) + ringPath(208, 194),
          evenOdd: true,
          run: [0, 106, 0, 918],
          light: ['#9ca3ad', '#484e57'],
          dark: ['#7c848f', '#363b42'],
          tintable: [0.42, 0.25],
          opacity: 0.82,
        },
        {
          // Delicate crosshair hairlines behind the sweep.
          path: 'M508 106H516V918H508ZM106 508H918V516H106Z',
          light: '#646c76',
          dark: '#48505a',
          tintable: 0.25,
          opacity: 0.28,
        },
      ],
    },
    {
      shadow: { kind: 'chromatic', opacity: 0.55 },
      translucency: 0.22,
      glass: { zoom: 1.24, rimZoom: 0.86, bevel: 42, dispersion: 0.32 },
      layers: [
        {
          // Luminous top 90-degree radar sweep cone with frosted glass refraction.
          path: topRadarWedge(402),
          run: [512, 110, 512, 512],
          light: ['#62f5c0', '#16b385'],
          dark: ['#4ee8b4', '#0e9670'],
          tintable: [0.95, 0.72],
          opacity: 0.86,
        },
      ],
    },
    {
      shadow: { kind: 'neutral', opacity: 0.55 },
      layers: [
        {
          // Soft luminous center halo behind the crisp center ring.
          path: circlePath(512, 512, 108),
          glow: [512, 512, 108],
          fade: 0,
          light: '#7ffad0',
          dark: '#5ae6b8',
          tintable: 0.7,
          opacity: 0.55,
        },
        {
          // Crisp glowing white center beacon ring.
          path: ringPath(74, 42),
          evenOdd: true,
          light: ['#ffffff', '#e6eef2'],
          dark: ['#ffffff', '#d8e4ec'],
          tintable: [0.22, 0.14],
        },
      ],
    },
  ],
};
