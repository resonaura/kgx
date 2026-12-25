/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import { circlePath, rectPath, type LayeredIcon } from '@kgx/icons';
import { Box, Button, Text } from '@kgx/ui';
import type { Program } from '../programs/catalogue.js';

/** Programs that did not come with the system: they are asked about once, and can be removed. */
export const EXTRAS: readonly Program[] = [
  {
    id: 'counter',
    name: 'Row Counter',
    title: 'Row Counter',
    categories: ['Utility'],
    keywords: ['knitting', 'count'],
    removable: true,
    width: 300,
    height: 260,
    limits: { minWidth: 240, minHeight: 220 },
  },
  {
    id: 'dice',
    name: 'Dice',
    title: 'Dice',
    categories: ['Game'],
    keywords: ['random', 'board'],
    removable: true,
    width: 300,
    height: 260,
    limits: { minWidth: 240, minHeight: 220 },
  },
];

const PIPS = [
  [352, 352],
  [672, 352],
  [512, 512],
  [352, 672],
  [672, 672],
] as const;

export const EXTRA_ART: Readonly<Record<string, LayeredIcon>> = {
  counter: {
    ground: { light: ['#ff9f7a', '#d8456b'], dark: ['#5a2130', '#260d16'] },
    groups: [
      {
        shadow: { kind: 'neutral', opacity: 0.3 },
        layers: [
          {
            path: [352, 512, 672].map((y) => rectPath(300, y - 38, 424, 76, 38)).join(''),
            light: ['#ffffff', '#ffe3d8'],
            dark: ['#ffc4b0', '#e0708a'],
            tintable: [1, 0.74],
          },
        ],
      },
    ],
  },
  dice: {
    ground: { light: ['#53d3a4', '#0c8d72'], dark: ['#0f4a3c', '#062019'] },
    groups: [
      {
        shadow: { kind: 'neutral', opacity: 0.35 },
        layers: [
          {
            path: rectPath(232, 232, 560, 560, 130),
            light: ['#ffffff', '#e4f6ef'],
            dark: ['#d4efe5', '#8cc4b2'],
            tintable: [1, 0.74],
          },
          {
            path: PIPS.map(([x, y]) => circlePath(x, y, 52)).join(''),
            light: ['#0f7a63', '#0a5f4d'],
            dark: ['#0b3a2f', '#062019'],
            tintable: [0.25, 0.2],
          },
        ],
      },
    ],
  },
};

/** What the window of such a program shows. */
export function Extra({ id }: { readonly id: string }): React.ReactElement {
  const dice = id === 'dice';
  const [value, setValue] = React.useState(dice ? 5 : 0);
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(18),
          width: pct(100),
          height: pct(100),
          padding: insets(20),
        },
      }}
    >
      <Text size={64} weight={600} tone="primary" role="status">
        {String(value)}
      </Text>
      <Button
        variant="primary"
        onClick={() => setValue(dice ? 1 + Math.floor(Math.random() * 6) : value + 1)}
      >
        {dice ? 'Roll' : 'Next Row'}
      </Button>
    </Box>
  );
}
