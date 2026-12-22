/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What components are made of, alone: a difference here is one in all of them. */

import {
  corners,
  px,
  rgba,
  type BackdropEffect,
  type MaterialIR,
  type ShadowSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { Box } from '@kgx/ui';
import type { Specimen } from '../../../studio/src/gallery/types.js';

const INK = rgba(0, 0, 0);
const PAPER = rgba(237, 240, 245);
const BLUE = rgba(38, 102, 242);
const CLAY = rgba(217, 102, 64);

/** Boxes side by side on paper, with room for their shadows. */
function Row({ styles }: { readonly styles: readonly UiStyleSpec[] }) {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          gap: px(44),
          padding: { top: px(36), right: px(36), bottom: px(36), left: px(36) },
        },
        material: { kind: 'solid', color: PAPER },
      }}
    >
      {styles.map((style, index) => (
        <Box
          key={index}
          style={{
            ...style,
            layout: { width: px(72), height: px(72), flexShrink: 0, ...style.layout },
          }}
        />
      ))}
    </Box>
  );
}

const solid = (color = PAPER): MaterialIR => ({ kind: 'solid', color });
const shadow = (blurRadius: number, more: Partial<ShadowSpec> = {}): ShadowSpec => ({
  offsetX: 0,
  offsetY: 0,
  blurRadius,
  color: rgba(0, 0, 0, 0.6),
  ...more,
});

/** A box in the layer that `left`, `top`, `width` and `height` place it in. */
const placed = (left: number, top: number, width: number, height: number) => ({
  position: 'absolute' as const,
  inset: { top: px(top), left: px(left) },
  width: px(width),
  height: px(height),
});

/**
 * Glass over two halves. They go on beyond it, because what is just outside of glass counts in the
 * engine and on a phone, while a browser sees the inside again there.
 */
function Through({ glass }: { readonly glass: readonly BackdropEffect[] }) {
  const height = 80 + glass.length * 60;
  return (
    <Box style={{ layout: { position: 'relative', width: px(300), height: px(height) } }}>
      <Box style={{ layout: placed(0, 0, 150, height), material: solid(CLAY) }} />
      <Box style={{ layout: placed(150, 0, 150, height), material: solid() }} />
      {glass.map((backdrop, index) => (
        <Box
          key={index}
          style={{
            layout: placed(60, 40 + index * 60, 180, 60),
            material: {
              kind: 'backdrop',
              backdrop: { tintColor: rgba(255, 255, 255), tintOpacity: 0, ...backdrop },
              fallbackColor: PAPER,
            },
          }}
        />
      ))}
    </Box>
  );
}

export const materials: readonly Specimen[] = [
  {
    name: 'Shadows',
    render: () => (
      <Box>
        <Row
          styles={[
            { material: solid(), shadows: [shadow(24)], corners: corners(16) },
            { material: solid(), shadows: [shadow(12, { offsetY: 8 })] },
            {
              material: solid(),
              shadows: [shadow(30, { spreadRadius: -6, offsetY: 10 })],
              corners: corners(999, 'round'),
            },
          ]}
        />
        <Row
          styles={[
            { material: solid(), shadows: [shadow(20, { inset: true })], corners: corners(16) },
            { material: solid(), shadows: [shadow(0, { spreadRadius: 4, color: BLUE })] },
            { material: solid(), shadows: [shadow(4, { offsetX: 3, offsetY: 3 }), shadow(28)] },
          ]}
        />
      </Box>
    ),
  },
  {
    name: 'Blur',
    render: () => (
      <Row
        styles={[4, 10, 16].map((radius) => ({
          material: { kind: 'blur', blur: { radius }, tint: BLUE },
        }))}
      />
    ),
  },
  {
    name: 'Blur behind',
    render: () => <Through glass={[{ blurRadius: 3 }, { blurRadius: 9 }, { blurRadius: 13 }]} />,
  },
  {
    name: 'Colours behind',
    render: () => (
      <Through
        glass={[
          { blurRadius: 10, saturation: 1.6 },
          { blurRadius: 10, saturation: 0.2, brightness: 0.7 },
          { blurRadius: 10, contrast: 1.5, tintOpacity: 0.3 },
        ]}
      />
    ),
  },
  {
    name: 'Gradients and corners',
    render: () => (
      <Row
        styles={[
          {
            material: {
              kind: 'gradient',
              gradientType: 'linear',
              angleDeg: 120,
              stops: [
                { offset: 0, color: BLUE },
                { offset: 0.4, color: PAPER },
                { offset: 1, color: CLAY },
              ],
            },
            corners: corners(24),
          },
          {
            material: {
              kind: 'gradient',
              gradientType: 'radial',
              angleDeg: 0,
              stops: [
                { offset: 0, color: CLAY },
                { offset: 1, color: rgba(38, 102, 242, 0) },
              ],
            },
            corners: corners(24, 'round'),
          },
          {
            material: solid(CLAY),
            corners: { ...corners(30), topLeft: 4, bottomRight: 0 },
            border: { width: 3, color: INK },
          },
        ]}
      />
    ),
  },
];
