/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, rgba, type ColorValue } from '@kgx/ir';
import { iconColor, type IconColors, type LayeredIconLook } from '@kgx/icons';
import { ClockHands, useClock } from '@kgx/shell';
import { Box, Text } from '@kgx/ui';

/** What of an icon shows this moment, above its picture and in the colours of its theme. */
export type LivePart = (look: LayeredIconLook) => (size: number) => React.ReactElement;

const INK: IconColors = { light: '#1c1c1e', dark: '#f5f5f7', tintable: 1 };
const RED: IconColors = { light: '#ff3b30', dark: '#ff453a', tintable: 0.86 };
const ORANGE: IconColors = { light: '#ff8a00', dark: '#ff9f0a', tintable: 0.8 };

function colorOf(colors: IconColors, look: LayeredIconLook): ColorValue {
  const { color, opacity } = iconColor(colors, look);
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) =>
    Number.parseInt(color.slice(at, at + 2), 16),
  );
  return rgba(red, green, blue, opacity);
}

function Leaf({
  size,
  ink,
  accent,
}: {
  readonly size: number;
  readonly ink: ColorValue;
  readonly accent: ColorValue;
}) {
  const now = useClock();
  return (
    <Box
      dataKind="calendar-leaf"
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        },
      }}
    >
      <Text
        style={{ typography: { size: size * 0.15, weight: 600, lineHeight: 1.1, color: accent } }}
      >
        {now.toLocaleDateString(undefined, { weekday: 'short' })}
      </Text>
      <Text
        style={{
          layout: { margin: insets(size * -0.02, 0, size * 0.03, 0) },
          typography: { size: size * 0.5, weight: 400, lineHeight: 1, color: ink },
        }}
      >
        {String(now.getDate())}
      </Text>
    </Box>
  );
}

export const LIVE: Readonly<Record<string, LivePart>> = {
  clock: (look) => {
    const ink = colorOf(INK, look);
    const hour = { length: 0.36, width: 0.046, tail: 0.05, color: ink };
    const minute = { length: 0.55, width: 0.034, tail: 0.05, color: ink };
    const second = { length: 0.62, width: 0.028, tail: 0.14, color: colorOf(ORANGE, look) };
    return (size) => <ClockHands hour={hour} minute={minute} second={second} size={size} />;
  },
  calendar: (look) => {
    const [ink, accent] = [colorOf(INK, look), colorOf(RED, look)];
    return (size) => <Leaf size={size} ink={ink} accent={accent} />;
  },
};
