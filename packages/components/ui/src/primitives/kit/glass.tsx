/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { colorToken, corners, insets, LiquidGlassMaterial, rgba, type ColorValue } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { createGlassSurfaceMaterial, parseColorInput } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, type BoxProps } from '../elements.js';
import { GlassRim } from '../glass-rim.js';
import { GlassWithinContext } from './controllable.js';
import { useInteractivePress } from './press.js';

export interface GlassProps extends BoxProps {
  /** `regular` frosts backdrop for legibility; `clear` preserves backdrop clarity with rim refraction. */
  readonly variant?: 'regular' | 'clear' | 'menu';
  /** Responds to pointer/keyboard press with radial sheen, growth, and rubber-band pull. */
  readonly interactive?: boolean;
  /** Optional CSS color or structured `ColorValue` tinting the glass surface. */
  readonly tint?: string | ColorValue;
  readonly blurPx?: number;
  readonly radiusPx?: number;
  readonly refractionStrength?: number;
}

/**
 * Unified Liquid Glass surface container powered by `LiquidGlassMaterial` (`haus.liquid-glass.v1`)
 * and `<GlassRim />`, with optional interactive press response and nested glass-within context.
 */
export function Glass({
  variant = 'regular',
  interactive = false,
  tint,
  blurPx,
  radiusPx,
  refractionStrength,
  paddingPx = 16,
  style,
  children,
  onLayout,
  onPointerDownEvent,
  onPointerMoveEvent,
  onPointerUpEvent,
  onPointerCancel,
  onKeyDown,
  ...rest
}: GlassProps): React.ReactElement {
  const ctx = useKgxUi();
  const within = React.useContext(GlassWithinContext);
  const press = useInteractivePress({
    active: interactive,
    disabled: rest.disabled,
    reducedMotion: ctx.viewport.reducedMotion,
  });

  const resolvedRadius = radiusPx ?? ctx.theme.palette.radii.card;
  const resolvedTint =
    tint !== undefined ? parseColorInput(tint, ctx.theme.color('glassRegular')) : undefined;

  const material = React.useMemo(
    () =>
      createGlassSurfaceMaterial(ctx.theme, {
        variant: within && variant !== 'menu' ? 'within' : variant,
        tint: resolvedTint,
        blurRadius: blurPx,
        refractionStrength,
        rimPreset: 'none',
        reducedTransparency: ctx.viewport.reducedTransparency,
      }),
    [
      blurPx,
      ctx.theme,
      ctx.viewport.reducedTransparency,
      refractionStrength,
      resolvedTint,
      variant,
      within,
    ],
  );

  const resolvedStyle = composeStyles(
    {
      layout: {
        position: 'relative',
        zIndex: 0,
        display: 'flex',
        direction: 'column',
        padding: insets(paddingPx),
      },
      material,
      corners: corners(resolvedRadius, 'superellipse', 1.4),
      border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
      shadows: [
        {
          offsetX: 0,
          offsetY: 1,
          blurRadius: 3,
          color: rgba(0, 0, 0, ctx.theme.mode === 'dark' ? 0.18 : 0.06),
        },
      ],
      ...(interactive ? { selectNone: true, cursor: 'default' as const } : {}),
    },
    style,
  );
  const { material: backdropMaterial, ...containerStyle } = resolvedStyle;

  return (
    <GlassWithinContext.Provider value={true}>
      <Box
        {...rest}
        dataKind={rest.dataKind ?? 'glass-surface'}
        motionLayer={interactive ? press.motionLayer : undefined}
        motionLayerRef={interactive ? press.motionLayerRef : undefined}
        style={containerStyle}
        onLayout={
          interactive || onLayout
            ? (sz) => {
                press.onLayout(sz);
                onLayout?.(sz);
              }
            : undefined
        }
        onPointerDownEvent={
          interactive
            ? (ev) => {
                press.onPointerDownEvent(ev);
                onPointerDownEvent?.(ev);
              }
            : onPointerDownEvent
        }
        onPointerMoveEvent={
          interactive && (press.onPointerMoveEvent || onPointerMoveEvent)
            ? (ev) => {
                press.onPointerMoveEvent?.(ev);
                onPointerMoveEvent?.(ev);
              }
            : onPointerMoveEvent
        }
        onPointerUpEvent={
          interactive && (press.onPointerUpEvent || onPointerUpEvent)
            ? (ev) => {
                press.onPointerUpEvent?.(ev);
                onPointerUpEvent?.(ev);
              }
            : onPointerUpEvent
        }
        onPointerCancel={
          interactive && (press.onPointerCancel || onPointerCancel)
            ? () => {
                press.onPointerCancel?.();
                onPointerCancel?.();
              }
            : onPointerCancel
        }
        onKeyDown={
          interactive
            ? (ev) => {
                press.onKeyDown(ev);
                onKeyDown?.(ev);
              }
            : onKeyDown
        }
      >
        <Box
          ariaHidden
          style={{
            layout: { position: 'absolute', inset: insets(0), zIndex: -1, overflow: 'hidden' },
            corners: resolvedStyle.corners,
            material: backdropMaterial,
            pointerEvents: 'none',
          }}
        />
        {children}
        {variant !== 'menu' && !ctx.viewport.reducedTransparency && (
          <GlassRim
            preset={resolvedRadius >= 100 ? 'pill' : 'card'}
            continuous={resolvedStyle.corners?.shape === 'superellipse'}
            radiusPx={resolvedStyle.corners?.topLeft ?? resolvedRadius}
            opacity={variant === 'clear' ? 0.85 : 0.65}
          />
        )}
      </Box>
    </GlassWithinContext.Provider>
  );
}

export interface GlassLayerProps {
  readonly className?: string;
  /** Backdrop blur, clamped to 0–32 px. */
  readonly blurPx?: number;
  /** Rim refraction, clamped to ±40. */
  readonly refractionStrength?: number;
  readonly chromaticDispersion?: number;
  readonly radiusPx?: number;
}

/**
 * Decorative Liquid Glass layer: fills its positioned parent behind the content, takes no
 * pointer input and is hidden from assistive technology. Use `Glass` for a glass container.
 */
export function GlassLayer({
  className,
  blurPx = 10,
  refractionStrength = 18,
  chromaticDispersion = 0.65,
  radiusPx = 26,
}: GlassLayerProps): React.ReactElement {
  const material = React.useMemo(
    () =>
      new LiquidGlassMaterial({
        blurRadius: Math.max(0, Math.min(32, blurPx)),
        refractionStrength: Math.max(-40, Math.min(40, refractionStrength)),
        chromaticDispersion,
        rimPreset: 'panel',
      }),
    [blurPx, chromaticDispersion, refractionStrength],
  );
  return (
    <Box
      ariaHidden
      className={className}
      dataKind="glass-layer"
      style={{
        layout: { position: 'absolute', inset: insets(0) },
        corners: corners(radiusPx, 'superellipse', 1.4),
        material,
        pointerEvents: 'none',
      }}
    />
  );
}
