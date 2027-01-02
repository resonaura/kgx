/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostProgressiveBlurProps, HostVariableBlurProps, RenderContext } from '@kgx/host';
import { COMPILED_PROGRESSIVE_BLUR_WGSL, COMPILED_VARIABLE_BLUR_WGSL } from '@kgx/shaders';
import { styleFor } from './style.js';

const PROGRESSIVE_TIERS = [
  { scale: 0.22, offset: 0.04, plateau: 0.48 },
  { scale: 0.52, offset: 0.22, plateau: 0.72 },
  { scale: 1, offset: 0.42, plateau: 0.92 },
] as const;

const VARIABLE_TIERS = [
  { scale: 0.045, start: 0.0, end: 0.42, withScrim: false },
  { scale: 0.11, start: 0.1, end: 0.56, withScrim: false },
  { scale: 0.23, start: 0.22, end: 0.7, withScrim: false },
  { scale: 0.42, start: 0.36, end: 0.84, withScrim: false },
  { scale: 0.68, start: 0.5, end: 0.94, withScrim: false },
  { scale: 1.0, start: 0.64, end: 1.0, withScrim: true },
] as const;

export function renderProgressiveBlur(
  { maxRadius, start, edge = 'bottom', style }: HostProgressiveBlurProps,
  context: RenderContext,
) {
  const edgeMode = edge === 'left' ? 3 : edge === 'right' ? 2 : edge === 'top' ? 1 : 0;
  return (
    <div
      style={{
        ...styleFor(style, context),
        pointerEvents: 'none',
      }}
    >
      {PROGRESSIVE_TIERS.map((tier) => {
        const span = 1 - start;
        const begin = start + span * tier.offset;
        const plateau = start + span * tier.plateau;
        return (
          <div
            key={tier.scale}
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              pointerEvents: 'none',
              shader: {
                label: 'haus.progressive-blur.v1',
                wgsl: COMPILED_PROGRESSIVE_BLUR_WGSL,
                samplesBackdrop: true,
                time: 0,
                backdropBlurRadius: Math.max(0.5, maxRadius * tier.scale),
                params: [begin, edgeMode, plateau],
              },
            }}
          />
        );
      })}
    </div>
  );
}

/**
 * Multi-tier variable backdrop blur (macOS `CAFilter` `variableBlur` / feathered halo) rendered
 * via the canonical `haus.variable-blur.v1` WGSL SDF shader. Starts blurring outside the floating
 * cluster at 0 radius and smoothly intensifies inward toward and between floating Liquid Glass tiles.
 */
export function renderVariableBlur(
  {
    maxRadius,
    spread,
    cornerRadius = 28,
    bleed,
    scrimOpacity = 0,
    saturation = 1.08,
    style,
  }: HostVariableBlurProps,
  context: RenderContext,
) {
  const left = bleed?.left ?? spread;
  const top = bleed?.top ?? spread;
  const right = bleed?.right ?? spread;
  const bottom = bleed?.bottom ?? spread;
  const dark = context.theme.mode === 'dark';
  const scrimColor = dark ? 'rgba(10, 10, 14, 1)' : 'rgba(248, 248, 252, 1)';

  return (
    <div
      style={{
        ...styleFor(style, context),
        pointerEvents: 'none',
      }}
    >
      {VARIABLE_TIERS.map((tier) => (
        <div
          key={tier.scale}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            pointerEvents: 'none',
            shader: {
              label: 'haus.variable-blur.v1',
              wgsl: COMPILED_VARIABLE_BLUR_WGSL,
              samplesBackdrop: true,
              time: 0,
              backdropBlurRadius: Math.max(0.5, maxRadius * tier.scale),
              params: [
                left,
                top,
                right,
                bottom,
                spread,
                cornerRadius,
                tier.start,
                tier.end,
                tier.withScrim ? scrimOpacity : 0,
                tier.withScrim ? saturation : 1,
                0,
                0,
              ],
              colors: [scrimColor],
            },
          }}
        />
      ))}
    </div>
  );
}
