/* SPDX-License-Identifier: Apache-2.0. */
import { useState, type ReactElement, type ReactNode } from 'react';
import {
  colorToken,
  corners,
  insets,
  GradientMaterial,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { composeStyles } from '../../styles/sheet.js';
import { Box } from '../elements.js';
import { useKgxUi } from '../context.js';

export type SkeletonAnimationType = 'shimmer' | 'pulse' | 'none';

declare module '../context.js' {
  interface UiContextExtensions {
    /** Shared default for loading placeholders; individual Skeleton props take precedence. */
    readonly skeletonAnimationType?: SkeletonAnimationType;
  }
}

export interface SkeletonProps {
  readonly id?: string;
  readonly className?: string;
  readonly animationType?: SkeletonAnimationType;
  readonly style?: UiStyleSpec;
  readonly children?: ReactNode;
}

/** A decorative loading shape; use the existing layout/style API to size and compose it. */
export function Skeleton({
  id,
  className,
  animationType,
  style,
  children,
}: SkeletonProps): ReactElement {
  const { viewport, skeletonAnimationType } = useKgxUi();
  const [width, setWidth] = useState(120);
  const animation = viewport.reducedMotion
    ? 'none'
    : (animationType ?? skeletonAnimationType ?? 'shimmer');
  return (
    <Box
      id={id}
      className={className}
      ariaHidden
      dataKind="skeleton"
      onLayout={
        animation === 'shimmer'
          ? (bounds) => {
              if (bounds.width > 0)
                setWidth((previous) => (previous === bounds.width ? previous : bounds.width));
            }
          : undefined
      }
      motion={
        animation === 'pulse'
          ? {
              animate: { opacity: [1, 0.45, 1] },
              durationMs: 1500,
              repeat: 'Infinity',
              ease: 'easeInOut',
            }
          : undefined
      }
      style={composeStyles(
        {
          layout: { position: 'relative', width: pct(100), height: px(16), overflow: 'hidden' },
          material: new SolidMaterial(colorToken('soft')),
          corners: corners(6),
          pointerEvents: 'none',
        },
        style,
      )}
    >
      {children}
      {animation === 'shimmer' && (
        <Box
          ariaHidden
          dataKind="skeleton-shimmer"
          style={{
            layout: {
              position: 'absolute',
              inset: insets(0),
              width: pct(60),
              height: pct(100),
            },
            material: new GradientMaterial(
              [
                { offset: 0, color: transparentColor },
                { offset: 0.5, color: colorToken('surfaceElevated') },
                { offset: 1, color: transparentColor },
              ],
              90,
            ),
            pointerEvents: 'none',
          }}
          motion={{
            animate: { x: [-width * 0.6, width] },
            durationMs: 1500,
            repeat: 'Infinity',
            ease: 'linear',
          }}
        />
      )}
    </Box>
  );
}
