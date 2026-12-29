/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale, formatSystemDate } from '../locale/system.js';
import { iconColor, type IconColors, type LayeredIconLook } from '@kgx/icons';
import { insets, rgba, type ColorValue } from '@kgx/ir';
import { ClockHands, useClock } from '@kgx/shell';
import { Box, Text } from '@kgx/ui';
import * as React from 'react';

/** What of an icon shows this moment, above its picture and in the colours of its theme. */
export type LivePart = (look: LayeredIconLook) => (size: number) => React.ReactElement;

const INK: IconColors = { light: '#1c1c1e', dark: '#f5f5f7', tintable: 1 };
const RED: IconColors = { light: '#ff3b30', dark: '#ff453a', tintable: 0.86 };
function colorOf(colors: IconColors, look: LayeredIconLook): ColorValue {
  const { color, opacity } = iconColor(colors, look);
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) =>
    Number.parseInt(color.slice(at, at + 2), 16),
  );
  return rgba(red, green, blue, opacity);
}

const Leaf = React.memo(function Leaf({
  size,
  ink,
  accent,
}: {
  readonly size: number;
  readonly ink: ColorValue;
  readonly accent: ColorValue;
}) {
  const system = useSystemTimeLocale();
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
        {formatSystemDate(system, now, { weekday: 'short' })}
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
});
const ClockNumerals = React.memo(function ClockNumerals({
  size,
  ink,
}: {
  readonly size: number;
  readonly ink: ColorValue;
}): React.ReactElement {
  const labels = [
    ['12', 0.13, 0.38, 0.69, 0.38],
    ['3', 0.41, 0.13, 0.41, 0.69],
    ['6', 0.69, 0.38, 0.13, 0.38],
    ['9', 0.41, 0.69, 0.41, 0.13],
  ] as const;
  return (
    <>
      {labels.map(([value, top, right, bottom, left]) => (
        <Box
          key={value}
          style={{
            layout: {
              position: 'absolute',
              inset: insets(size * top, size * right, size * bottom, size * left),
              alignItems: 'center',
              justifyContent: 'center',
            },
          }}
        >
          <Text
            style={{ typography: { size: size * 0.14, weight: 500, lineHeight: 1, color: ink } }}
          >
            {value}
          </Text>
        </Box>
      ))}
    </>
  );
});
export const LIVE: Readonly<Record<string, LivePart>> = {
  clock: (look) => {
    const ink = colorOf(INK, look);
    const hour = { length: 0.5, width: 0.075, tail: 0.05, color: ink };
    const minute = { length: 0.74, width: 0.07, tail: 0.05, color: ink };
    return (size) => (
      <>
        <ClockNumerals size={size} ink={ink} />
        <ClockHands hour={hour} minute={minute} size={size} />
      </>
    );
  },
  calendar: (look) => {
    const [ink, accent] = [colorOf(INK, look), colorOf(RED, look)];
    return (size) => <Leaf size={size} ink={ink} accent={accent} />;
  },
};
