/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, type UiStyleSpec } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { around, linePath } from '@kgx/icons';
import { ClockHands, useClock } from '@kgx/shell';
import { Box, Text, useKgxUi, VectorGraphic } from '@kgx/ui';
import { WALLPAPERS, wallpaperMaterial } from '../core/wallpapers.js';

const fill: UiStyleSpec = { layout: { position: 'absolute', inset: insets(0) } };

const MARKS = Array.from({ length: 60 }, (_, index) => index);
const TOP = [0, 0] as const;

/** The marks of a dial, on a square of 200 around its middle. */
const marks = (long: boolean): string =>
  MARKS.filter((index) => (index % 5 === 0) === long)
    .map((index) => {
      const [from, to] = [around(TOP, long ? 86 : 91, index * 6), around(TOP, 96, index * 6)];
      return linePath([from[0] + 100, from[1] + 100], [to[0] + 100, to[1] + 100], long ? 2.4 : 1);
    })
    .join('');
const LONG = marks(true);
const SHORT = marks(false);
const DIAL = 220;

export function Clock() {
  const now = useClock();
  const { theme } = useKgxUi();
  const ink = colorToken('textPrimary');
  return (
    <Box
      style={{
        layout: {
          ...fill.layout,
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(14),
        },
      }}
    >
      <Box
        role="img"
        ariaLabel={now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
        style={{ layout: { position: 'relative', width: px(DIAL), height: px(DIAL) } }}
      >
        <VectorGraphic
          viewWidth={200}
          viewHeight={200}
          width={DIAL}
          height={DIAL}
          preserveColors
          paths={[
            { d: SHORT, fill: resolveColorToCss(colorToken('textSecondary'), theme, false) },
            { d: LONG, fill: resolveColorToCss(ink, theme, false) },
          ]}
        />
        <ClockHands
          hour={{ length: 0.5, width: 0.05, tail: 0.06, color: ink }}
          minute={{ length: 0.78, width: 0.034, tail: 0.06, color: ink }}
          second={{ length: 0.86, width: 0.014, tail: 0.16, color: colorToken('hueOrange') }}
        />
      </Box>
      <Text tone="secondary" size={14}>
        {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
      </Text>
    </Box>
  );
}

export function Photos() {
  const pictures = [...WALLPAPERS, ...WALLPAPERS].map((wallpaper, index) => ({
    ...wallpaper,
    dark: index >= WALLPAPERS.length,
  }));
  return (
    <Box
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), top: px(0), right: px(0) },
          display: 'flex',
          direction: 'row',
          wrap: 'wrap',
          alignItems: 'start',
          gap: px(10),
          padding: insets(14),
        },
      }}
    >
      {pictures.map(({ id, name, dark }) => (
        <Box
          key={`${id}-${dark}`}
          role="img"
          ariaLabel={dark ? `${name} at Night` : name}
          style={{
            layout: { width: px(132), height: px(92) },
            corners: corners(8, 'round'),
            material: wallpaperMaterial(id, dark),
          }}
        />
      ))}
    </Box>
  );
}
