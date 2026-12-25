/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import { colorToken, corners, insets } from '@kgx/ir';
import { SolidMaterial } from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { createGlassSurfaceMaterial } from '../../tokens/controls.js';
import { useKgxUi } from '../context.js';
import { Box, type BoxProps } from '../elements.js';
import { designCard } from '../../design/card.js';
import { DecorationLayer } from '../../design/layer.js';

export interface CardProps extends BoxProps {
  readonly radiusPx?: number;
  readonly interactive?: boolean;
  readonly variant?: 'plain' | 'glass';
}
/** Server-style neutral card with an independent, overridable optical edge. */
export function Card({
  radiusPx: radiusProp,
  paddingPx: paddingProp,
  interactive = false,
  variant = 'plain',
  style,
  children,
  onPointerEnter,
  onPointerLeave,
  ...rest
}: CardProps) {
  const ctx = useKgxUi();
  const radiusPx = radiusProp ?? 24;
  const paddingPx = paddingProp ?? 22;
  const [hovered, setHovered] = React.useState(false);
  const designed = ctx.design
    ? designCard({
        design: ctx.design,
        variant,
        radiusPx: radiusProp,
        paddingPx: paddingProp,
        hovered,
        kitLook: {
          material:
            variant === 'glass'
              ? createGlassSurfaceMaterial(ctx.theme, {
                  variant: 'regular',
                  rimPreset: 'none',
                  reducedTransparency: ctx.viewport.reducedTransparency,
                })
              : new SolidMaterial(colorToken('card')),
          border: { width: 1, color: colorToken('border') },
          corners: corners(radiusPx),
          shadows: [],
        },
      })
    : undefined;
  const clickable = interactive || Boolean(rest.onPress);
  return (
    <Box
      {...rest}
      semantic={rest.semantic ?? 'section'}
      dataKind={rest.dataKind ?? 'card'}
      onPointerEnter={() => {
        if (interactive) setHovered(true);
        onPointerEnter?.();
      }}
      onPointerLeave={() => {
        if (interactive) setHovered(false);
        onPointerLeave?.();
      }}
      style={composeStyles(
        designed
          ? {
              ...designed.style,
              ...(clickable ? { cursor: 'pointer' } : {}),
              ...(designed.decoration.rim ? { glassRim: designed.decoration.rim } : {}),
            }
          : {
              layout: {
                display: 'flex',
                direction: 'column',
                flexShrink: 0,
                position: 'relative',
                overflow: 'hidden',
                padding: insets(paddingPx),
              },
              material:
                variant === 'glass'
                  ? createGlassSurfaceMaterial(ctx.theme, {
                      variant: 'regular',
                      rimPreset: 'none',
                      reducedTransparency: ctx.viewport.reducedTransparency,
                    })
                  : new SolidMaterial(colorToken('card')),
              border: { width: 1, color: colorToken('border') },
              corners: corners(radiusPx),
              shadows: [],
              ...(clickable ? { cursor: 'pointer' } : {}),
              glassRim: {
                preset: 'card',
                radiusPx: Math.max(0, (style?.corners?.topLeft ?? radiusPx) - 1),
                opacity: hovered ? 0.68 : 0.46,
              },
            },
        style,
      )}
    >
      {children}
      {designed?.decoration.overlay && (
        <DecorationLayer decoration={{ rim: null, overlay: designed.decoration.overlay }} />
      )}
    </Box>
  );
}
