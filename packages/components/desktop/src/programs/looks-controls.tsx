/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  GradientMaterial,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
} from '@kgx/ir';
import { systemColor } from '@kgx/theme-mizu';
import { Box, Pressable, Row, Stack, Text, type AppearanceMode } from '@kgx/ui';
import { ACCENTS, type Accent } from '../core/wishes.js';

/** macOS-style Light / Dark / Auto visual card selector. */
export function AppearanceCards({
  mode,
  onSelect,
}: {
  readonly mode: AppearanceMode;
  readonly onSelect: (mode: AppearanceMode) => void;
}): React.ReactElement {
  const cards: readonly { readonly value: AppearanceMode; readonly label: string }[] = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'auto', label: 'Auto' },
  ];
  return (
    <Row
      role="radiogroup"
      ariaLabel="Appearance"
      gapPx={12}
      style={{ layout: { alignItems: 'center' } }}
    >
      {cards.map(({ value, label }) => {
        const selected = mode === value;
        const lightBg = new GradientMaterial(
          [
            { offset: 0, color: rgba(180, 212, 246) },
            { offset: 1, color: rgba(236, 226, 244) },
          ],
          145,
        );
        const darkBg = new GradientMaterial(
          [
            { offset: 0, color: rgba(24, 34, 62) },
            { offset: 1, color: rgba(54, 42, 82) },
          ],
          145,
        );
        return (
          <Stack key={value} gapPx={4} style={{ layout: { alignItems: 'center' } }}>
            <Pressable
              role="radio"
              ariaLabel={label}
              ariaChecked={selected}
              onActivate={() => onSelect(value)}
              style={{
                layout: {
                  position: 'relative',
                  width: px(76),
                  height: px(50),
                  padding: insets(0),
                  overflow: 'hidden',
                },
                corners: corners(8, 'round'),
                material: value === 'dark' ? darkBg : lightBg,
                border: {
                  width: selected ? 2.5 : 1,
                  style: 'solid',
                  color: selected ? colorToken('accent') : colorToken('border'),
                },
              }}
            >
              {value === 'auto' && (
                <Box
                  ariaHidden
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { left: pct(50), top: px(0), right: px(0), bottom: px(0) },
                    },
                    material: darkBg,
                  }}
                />
              )}
              <Box
                ariaHidden
                style={{
                  layout: {
                    position: 'absolute',
                    inset: { left: px(12), top: px(13), right: px(10), bottom: px(7) },
                    overflow: 'hidden',
                  },
                  corners: corners(4, 'round'),
                  material: new SolidMaterial(
                    value === 'dark' ? rgba(36, 38, 46, 0.94) : rgba(252, 253, 255, 0.94),
                  ),
                  border: {
                    width: 0.75,
                    style: 'solid',
                    color: value === 'dark' ? rgba(255, 255, 255, 0.16) : rgba(0, 0, 0, 0.12),
                  },
                }}
              >
                {value === 'auto' && (
                  <Box
                    ariaHidden
                    style={{
                      layout: {
                        position: 'absolute',
                        inset: { left: pct(50), top: px(0), right: px(0), bottom: px(0) },
                      },
                      material: new SolidMaterial(rgba(36, 38, 46, 0.94)),
                    }}
                  />
                )}
              </Box>
            </Pressable>
            <Text tone={selected ? 'primary' : 'secondary'} size={11} weight={selected ? 600 : 500}>
              {label}
            </Text>
          </Stack>
        );
      })}
    </Row>
  );
}

/** The colours that go through the whole desktop, as dots; the ring is around the chosen one. */
export function Accents({
  chosen,
  dark,
  onChoose,
}: {
  readonly chosen: Accent;
  readonly dark: boolean;
  readonly onChoose: (accent: Accent) => void;
}): React.ReactElement {
  return (
    <Box
      role="radiogroup"
      ariaLabel="Accent"
      style={{ layout: { display: 'flex', direction: 'row', gap: px(4) } }}
    >
      {ACCENTS.map((name) => {
        const label = name === 'theme' ? 'Of the theme' : name;
        return (
          <Pressable
            key={name}
            role="radio"
            ariaLabel={label}
            title={label}
            ariaChecked={name === chosen}
            onActivate={() => onChoose(name)}
            style={{
              layout: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: px(22),
                height: px(22),
                padding: insets(0),
              },
              corners: corners(11, 'round'),
              material: new SolidMaterial(rgba(0, 0, 0, 0)),
              border: {
                width: 2,
                style: 'solid',
                color: name === chosen ? colorToken('textSecondary') : rgba(0, 0, 0, 0),
              },
            }}
          >
            <Box
              ariaHidden
              style={{
                layout: { width: px(14), height: px(14) },
                corners: corners(7, 'round'),
                material:
                  name === 'theme'
                    ? new GradientMaterial(
                        [
                          { offset: 0, color: colorToken('textPrimary') },
                          { offset: 1, color: colorToken('textMuted') },
                        ],
                        135,
                      )
                    : new SolidMaterial(systemColor(name, dark ? 'dark' : 'light')),
              }}
            />
          </Pressable>
        );
      })}
    </Box>
  );
}
