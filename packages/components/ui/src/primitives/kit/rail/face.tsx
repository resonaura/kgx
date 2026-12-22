/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px, type ColorValue } from '@kgx/ir';
import { Box, Stack, Text } from '../../elements.js';

/** What a choice in a bar shows: a word, or an icon over a short word. */
export function SegmentFace({
  icon,
  label,
  color,
  size,
  selected,
}: {
  readonly icon?: React.ReactNode;
  readonly label: React.ReactNode;
  readonly color: ColorValue;
  readonly size: number;
  readonly selected: boolean;
}): React.ReactElement {
  return icon ? (
    <Stack
      gapPx={1}
      align="center"
      justify="center"
      style={{ pointerEvents: 'none', typography: { color } }}
    >
      <Box
        ariaHidden
        style={{
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(24),
            height: px(24),
          },
          typography: { color },
        }}
      >
        {icon}
      </Box>
      <Text
        size={10}
        weight={500}
        style={{
          typography: {
            size: 10,
            weight: 500,
            lineHeight: 1.1,
            maxLines: 1,
            color,
          },
        }}
      >
        {label}
      </Text>
    </Stack>
  ) : typeof label === 'string' || typeof label === 'number' ? (
    <Text
      size={size}
      weight={selected ? 600 : 500}
      style={{
        typography: {
          size,
          weight: selected ? 600 : 500,
          lineHeight: 1.15,
          whiteSpace: 'nowrap',
          color,
        },
        pointerEvents: 'none',
      }}
    >
      {label}
    </Text>
  ) : (
    <Box
      style={{
        layout: {
          display: 'inline-flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(6),
        },
        typography: { color },
        pointerEvents: 'none',
      }}
    >
      {label}
    </Box>
  );
}
