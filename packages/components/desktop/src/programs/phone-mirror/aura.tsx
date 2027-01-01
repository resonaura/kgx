/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, type ColorValue } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { Box, Row, Text, useKgxUi, VectorGraphic } from '@kgx/ui';

/** Geometry shared across the floating phone body and its upward-unfolding chrome sleeve. */
export { TOP_REVEAL, SLEEVE_PAD } from './geometry.js';
export const STREAM_BEZEL = 7;

/** Crisp 3×3 Home Screen app-grid glyph matching macOS Phone Mirroring's top bar. */
export function HomeGridGlyph({
  size = 15,
  color,
}: {
  readonly size?: number;
  readonly color: ColorValue;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const fill = resolveColorToCss(color, theme, false);
  const cells = [2.2, 7.6, 13.0] as const;
  return (
    <VectorGraphic
      preserveColors
      viewWidth={18}
      viewHeight={18}
      width={size}
      height={size}
      fill="none"
      rects={cells.flatMap((y) =>
        cells.map((x) => ({ x, y, width: 2.8, height: 2.8, rx: 0.7, fill })),
      )}
    />
  );
}

/** Minimalist stacked-cards App Switcher glyph matching macOS Phone Mirroring's top bar. */
export function AppSwitcherGlyph({
  size = 17,
  color,
}: {
  readonly size?: number;
  readonly color: ColorValue;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const stroke = resolveColorToCss(color, theme, false);
  return (
    <VectorGraphic
      preserveColors
      viewWidth={20}
      viewHeight={18}
      width={size}
      height={Math.round(size * 0.9)}
      fill="none"
      rects={[
        {
          x: 8.6,
          y: 2.5,
          width: 8.4,
          height: 13,
          rx: 2,
          fill: 'none',
          stroke,
          strokeWidth: 1.45,
        },
      ]}
      paths={[
        {
          d: 'M6 4.4V13.6',
          fill: 'none',
          stroke,
          strokeWidth: 1.4,
          strokeLinecap: 'round',
        },
        {
          d: 'M3.4 6V12',
          fill: 'none',
          stroke,
          strokeWidth: 1.35,
          strokeLinecap: 'round',
        },
      ]}
    />
  );
}

/** Clean minimalist smartphone outline glyph for the calm ready/disconnected state. */
export function PhoneOutlineGlyph({
  size = 44,
  color,
}: {
  readonly size?: number;
  readonly color: ColorValue;
}): React.ReactElement {
  const { theme } = useKgxUi();
  const stroke = resolveColorToCss(color, theme, false);
  return (
    <VectorGraphic
      preserveColors
      viewWidth={36}
      viewHeight={58}
      width={Math.round(size * 0.62)}
      height={size}
      fill="none"
      rects={[
        {
          x: 2.5,
          y: 2.5,
          width: 31,
          height: 53,
          rx: 8,
          fill: 'none',
          stroke,
          strokeWidth: 2,
        },
      ]}
      paths={[
        {
          d: 'M14 7.5H22',
          fill: 'none',
          stroke,
          strokeWidth: 2,
          strokeLinecap: 'round',
        },
        {
          d: 'M13.5 49.5H22.5',
          fill: 'none',
          stroke,
          strokeWidth: 2,
          strokeLinecap: 'round',
        },
      ]}
    />
  );
}

const PILL_EASE = [0.22, 1, 0.36, 1] as const;

/** Subtle floating BLE HID pairing hint shown at the bottom edge during Tier 2 sessions. */
export function MirrorBleHint({
  text,
  reduced,
}: {
  readonly text: string;
  readonly reduced: boolean;
}): React.ReactElement {
  return (
    <Box
      motion={{
        initial: { opacity: 0, y: 10 },
        animate: { opacity: 1, y: 0 },
        durationMs: reduced ? 0 : 220,
        ease: PILL_EASE,
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(12), right: px(12), bottom: px(22) },
          padding: insets(8, 12),
          zIndex: 15,
        },
        corners: corners(14, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('shadow', 0.74)),
        border: { width: 0.5, style: 'solid', color: colorToken('infoForeground', 0.18) },
        pointerEvents: 'none',
      }}
    >
      <Text
        size={11}
        style={{ typography: { color: colorToken('infoForeground', 0.9), align: 'center' } }}
      >
        {text}
      </Text>
    </Box>
  );
}

/** Transient Shared Clipboard / shortcut feedback pill. */
export function MirrorNotePill({
  text,
  reduced,
}: {
  readonly text: string;
  readonly reduced: boolean;
}): React.ReactElement {
  return (
    <Row
      justify="center"
      motion={{
        initial: reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.95, blur: 4 },
        animate: { opacity: 1, y: 0, scale: 1, blur: 0 },
        durationMs: reduced ? 0 : 200,
        ease: PILL_EASE,
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(12), right: px(12), bottom: px(26) },
          zIndex: 18,
        },
        pointerEvents: 'none',
      }}
    >
      <Box
        style={{
          layout: { padding: insets(6, 14) },
          corners: corners(99, 'round'),
          material: new SolidMaterial(colorToken('shadow', 0.8)),
          border: { width: 0.5, style: 'solid', color: colorToken('infoForeground', 0.18) },
        }}
      >
        <Text
          size={11.5}
          weight={500}
          style={{ typography: { color: colorToken('infoForeground', 0.96) } }}
        >
          {text}
        </Text>
      </Box>
    </Row>
  );
}
