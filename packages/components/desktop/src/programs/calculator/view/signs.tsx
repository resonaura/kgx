/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type * as React from 'react';
import { insets, type ColorValue } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { Box, Row, Text, useKgxUi, VectorGraphic } from '@kgx/ui';

/** Signs drawn on a square of 24, each around its middle: those of a font stand on a line. */
const SIGNS: Readonly<Record<string, string>> = {
  '÷': 'M5 12H19M12 6.6V6.7M12 17.3V17.4',
  '×': 'M6.8 6.8 17.2 17.2M17.2 6.8 6.8 17.2',
  '−': 'M5 12H19',
  '+': 'M5 12H19M12 5V19',
  '=': 'M5.5 9H18.5M5.5 15H18.5',
  '±': 'M16.6 4.4 7.4 19.6M3.4 7.4H9.4M6.4 4.4V10.4M14.6 17H20.6',
  '⌫': 'M9 5.5H18.6A2.4 2.4 0 0 1 21 7.9V16.1A2.4 2.4 0 0 1 18.6 18.5H9A2.4 2.4 0 0 1 7.2 17.7L3.4 13.2A1.9 1.9 0 0 1 3.4 10.8L7.2 6.3A2.4 2.4 0 0 1 9 5.5ZM11.3 9.5 16.3 14.5M16.3 9.5 11.3 14.5',
  basic: 'M4 7H10M7 4V10M14 7H20M4.8 14.8 9.2 19.2M9.2 14.8 4.8 19.2M14 15H20M14 19H20',
  scientific:
    'M10.5 4.6C8.6 3.8 7.4 4.8 7 7L5 18C4.7 19.6 3.9 20.2 2.8 19.8M4.6 10H9.6M12.6 12 18.6 19M18.6 12 12.6 19',
  programmer:
    'M7 8.6A1.6 1.6 0 0 1 8.6 7H15.4A1.6 1.6 0 0 1 17 8.6V15.4A1.6 1.6 0 0 1 15.4 17H8.6A1.6 1.6 0 0 1 7 15.4ZM10 3.5V7M14 3.5V7M10 17V20.5M14 17V20.5M3.5 10H7M3.5 14H7M17 10H20.5M17 14H20.5',
  formulas: 'M4 3.5V20H20.5M4 16C8 16 8.5 6 12 6S15.5 13 20 13',
};
export const isDrawn = (label: string): boolean => Object.hasOwn(SIGNS, label);

export function Sign({
  name,
  size,
  color,
  width = 1.8,
}: {
  readonly name: string;
  readonly size: number;
  readonly color: ColorValue;
  readonly width?: number;
}) {
  const { theme } = useKgxUi();
  return (
    <VectorGraphic
      ariaHidden
      preserveColors
      viewWidth={24}
      viewHeight={24}
      width={size}
      height={size}
      paths={[
        {
          d: SIGNS[name] ?? '',
          fill: 'none',
          stroke: resolveColorToCss(color, theme, false),
          strokeWidth: width,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
      ]}
    />
  );
}

/** `x^{2}`, `log_{10}`: small letters above and below the others. */
export function Written({
  text,
  size,
  color,
  weight = 500,
}: {
  readonly text: string;
  readonly size: number;
  readonly color: ColorValue;
  readonly weight?: 400 | 500 | 600;
}): React.ReactElement {
  const parts = [...text.matchAll(/([\^_])\{(.*?)\}|[^\^_]+/gu)];
  const typography = { color, whiteSpace: 'nowrap' as const, tabularNums: true };
  if (parts.length < 2) {
    return (
      <Text size={size} weight={weight} style={{ typography }}>
        {text}
      </Text>
    );
  }
  const shift = size * 0.62;
  return (
    <Row align="center" gapPx={0} style={{ layout: { flexShrink: 0 } }}>
      {parts.map(([whole, side, small]) => (
        <Box
          key={whole}
          style={{
            layout: {
              padding: side === '^' ? insets(0, 0, shift, 0) : insets(side ? shift : 0, 0, 0, 0),
              flexShrink: 0,
            },
          }}
        >
          <Text size={side ? Math.round(size * 0.62) : size} weight={weight} style={{ typography }}>
            {small ?? whole}
          </Text>
        </Box>
      ))}
    </Row>
  );
}
