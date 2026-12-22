/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Text } from '../../elements.js';
import type { SliderTick, SliderScale } from './scale.js';

/** Tick centers follow the travel of the thumb center, including both end insets. */
export function SliderTicks({
  ticks,
  scale,
  inset,
  top,
  width,
  segmented,
  trackHeight,
}: {
  readonly ticks: readonly SliderTick[];
  readonly scale: SliderScale;
  readonly inset: number;
  readonly top: number;
  readonly width: number;
  readonly segmented?: boolean;
  readonly trackHeight: number;
}) {
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(inset), right: px(inset), top: px(top) },
          height: px(0),
        },
        pointerEvents: 'none',
      }}
    >
      {ticks.map(({ value, label }) => {
        const position = scale.ratio(value);
        const cut = segmented && position > 0 && position < 1;
        return (
          <Box
            key={value}
            dataKind="slider-tick"
            dataAttrs={{ value: String(value) }}
            style={{
              layout: {
                position: 'absolute',
                inset: {
                  left:
                    width > 2 * inset ? px((width - 2 * inset) * position) : pct(position * 100),
                  top: px(0),
                },
                width: px(0),
                alignItems: 'center',
                display: 'flex',
                direction: 'column',
              },
            }}
          >
            {cut && (
              <Box
                style={{
                  layout: {
                    position: 'absolute',
                    inset: { top: px(-trackHeight - 3) },
                    width: px(2),
                    height: px(trackHeight),
                  },
                  material: new SolidMaterial(colorToken('surfaceSecondary')),
                }}
              />
            )}
            <Box
              style={{
                layout: { width: px(2), height: px(2), flexShrink: 0 },
                corners: corners(1, 'round'),
                material: new SolidMaterial(colorToken('textMuted')),
                opacity: 0.6,
              }}
            />
            {label != null && (
              <Box
                style={{
                  layout: {
                    position: 'absolute',
                    inset: {
                      top: px(3),
                      ...(position === 0
                        ? { left: px(-inset) }
                        : position === 1
                          ? { right: px(-inset) }
                          : {}),
                    },
                  },
                }}
              >
                {typeof label === 'string' || typeof label === 'number' ? (
                  <Text size={10.5} weight={500} style={{ typography: { whiteSpace: 'nowrap' } }}>
                    {label}
                  </Text>
                ) : (
                  label
                )}
              </Box>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
