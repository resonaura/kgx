/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { useState } from 'react';
import {
  Box,
  Chip,
  Row,
  ScrollView,
  SegmentedControl,
  Stack,
  Text,
  type ScrollbarStyleSpec,
  type ScrollbarVisibility,
} from '@kgx/ui';
import { SolidMaterial, colorToken, corners, insets, px } from '@kgx/ir';
import type { Specimen } from '../types.js';

type PresetId = 'theme' | 'slim' | 'accent';

const VISIBILITY_OPTIONS: readonly {
  readonly value: ScrollbarVisibility;
  readonly label: string;
}[] = [
  { value: 'whenScrolling', label: 'When Scrolling' },
  { value: 'hover', label: 'On Hover' },
  { value: 'always', label: 'Always' },
  { value: 'hidden', label: 'Hidden' },
];

const PRESET_OPTIONS: readonly { readonly value: PresetId; readonly label: string }[] = [
  { value: 'theme', label: 'Theme Adaptive' },
  { value: 'slim', label: 'Slim Pill (4px)' },
  { value: 'accent', label: 'Accent Rail' },
];

function presetSpec(preset: PresetId): ScrollbarStyleSpec | undefined {
  if (preset === 'slim') return { sizePx: 4, expandedSizePx: 8, radiusPx: 999, hideDelayMs: 700 };
  if (preset === 'accent') {
    return {
      sizePx: 6,
      expandedSizePx: 10,
      radiusPx: 999,
      thumbColor: colorToken('accent', 0.55),
      thumbHoverColor: colorToken('accent', 0.85),
      thumbActiveColor: colorToken('accent'),
      trackColor: colorToken('surfaceSecondary', 0.35),
    };
  }
  return undefined;
}

const LOG_ROWS = Array.from({ length: 24 }, (_, idx) => ({
  id: idx + 1,
  service: idx % 3 === 0 ? 'edge-gateway' : idx % 3 === 1 ? 'theme-engine' : 'compositor',
  latency: `${12 + ((idx * 7) % 45)}ms`,
  status: idx % 5 === 0 ? 'warning' : 'ok',
}));

function ScrollbarDemo() {
  const [visibility, setVisibility] = useState<ScrollbarVisibility>('whenScrolling');
  const [preset, setPreset] = useState<PresetId>('theme');
  const spec = presetSpec(preset);

  return (
    <Stack gapPx={14}>
      <Row gapPx={12} align="center" wrap>
        <SegmentedControl
          aria-label="Scrollbar visibility"
          value={visibility}
          options={VISIBILITY_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          onChange={(v) => setVisibility(v as ScrollbarVisibility)}
        />
        <SegmentedControl
          aria-label="Scrollbar preset"
          value={preset}
          options={PRESET_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          onChange={(v) => setPreset(v as PresetId)}
        />
      </Row>

      <Row gapPx={14} wrap align="stretch">
        <Stack gapPx={6} style={{ layout: { width: px(0), flexGrow: 1, minWidth: px(240) } }}>
          <Text size={12} weight={600} tone="muted">
            Vertical ScrollView ({visibility})
          </Text>
          <ScrollView
            scrollbarVisibility={visibility}
            scrollbar={spec}
            style={{
              layout: { height: px(210), padding: insets(10), gap: px(6) },
              material: new SolidMaterial(colorToken('surfaceSecondary', 0.5)),
              border: { width: 1, style: 'solid', color: colorToken('border') },
              corners: corners(12, 'round'),
            }}
          >
            {LOG_ROWS.map((row) => (
              <Row
                key={row.id}
                justify="between"
                align="center"
                style={{
                  layout: { padding: insets(8, 10) },
                  material: new SolidMaterial(colorToken('surface')),
                  border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                  corners: corners(8, 'round'),
                }}
              >
                <Row gapPx={8} align="center">
                  <Text mono size={11} tone="muted">{`#${String(row.id).padStart(2, '0')}`}</Text>
                  <Text size={13} weight={500}>
                    {row.service}
                  </Text>
                </Row>
                <Chip size="sm" variant="soft" color={row.status === 'ok' ? 'success' : 'warning'}>
                  {row.latency}
                </Chip>
              </Row>
            ))}
          </ScrollView>
        </Stack>

        <Stack gapPx={6} style={{ layout: { width: px(0), flexGrow: 1, minWidth: px(240) } }}>
          <Text size={12} weight={600} tone="muted">
            2D Overflow Box (style.layout.overflow = auto)
          </Text>
          <Box
            style={{
              layout: {
                height: px(210),
                overflow: 'auto',
                scrollbarVisibility: visibility,
                scrollbar: spec,
                padding: insets(12),
                gap: px(8),
              },
              material: new SolidMaterial(colorToken('surfaceSecondary', 0.5)),
              border: { width: 1, style: 'solid', color: colorToken('border') },
              corners: corners(12, 'round'),
            }}
          >
            {Array.from({ length: 12 }, (_, r) => (
              <Row key={r} gapPx={8} style={{ layout: { width: px(560), flexShrink: 0 } }}>
                {Array.from({ length: 6 }, (__, c) => (
                  <Box
                    key={c}
                    style={{
                      layout: { width: px(84), padding: insets(8), flexShrink: 0 },
                      material: new SolidMaterial(colorToken('surface')),
                      border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                      corners: corners(8, 'round'),
                    }}
                  >
                    <Text mono size={11} tone="muted">{`R${r + 1}·C${c + 1}`}</Text>
                  </Box>
                ))}
              </Row>
            ))}
          </Box>
        </Stack>
      </Row>
    </Stack>
  );
}

export const scrollbarSpecimen: Specimen = {
  name: 'Scrollbar',
  description:
    'Theme-adapted animated overlay scrollbar configured through style.layout.scrollbar and ScrollView, replacing browser scrollbars across DOM, Native, and Mobile renderers.',
  wide: true,
  render: () => <ScrollbarDemo />,
};
