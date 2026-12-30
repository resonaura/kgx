/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { px, type UiStyleSpec } from '@kgx/ir';

export interface ImperativeLayerValues {
  readonly left?: number;
  readonly top?: number;
  readonly x?: number;
  readonly y?: number;
  readonly width?: number;
  readonly height?: number;
  readonly opacity?: number;
  readonly scale?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
  /** Layout scale baked into width/height; renderers divide `scale` by it atomically. */
  readonly scaleDivisor?: number;
}

export interface HostMotionLayerHandle {
  set(values: ImperativeLayerValues): void;
  settle?(): void;
}

/** Folds imperative motion-layer values into a style; shared by every host. */
export function mergeMotionLayerIntoStyle(
  style: UiStyleSpec | undefined,
  layer: ImperativeLayerValues | undefined,
): UiStyleSpec | undefined {
  if (!layer) return style;
  const tx = (layer.left ?? 0) + (layer.x ?? 0);
  const ty = (layer.top ?? 0) + (layer.y ?? 0);
  const hasTranslate =
    layer.left !== undefined ||
    layer.top !== undefined ||
    layer.x !== undefined ||
    layer.y !== undefined;
  const divisor =
    layer.scaleDivisor !== undefined &&
    Number.isFinite(layer.scaleDivisor) &&
    layer.scaleDivisor > 0
      ? layer.scaleDivisor
      : 1;
  const effectiveScale =
    layer.scale !== undefined ? layer.scale / divisor : divisor !== 1 ? 1 / divisor : undefined;
  const hasScale =
    effectiveScale !== undefined || layer.scaleX !== undefined || layer.scaleY !== undefined;
  const baseInset = style?.layout?.inset;
  const nextInset =
    baseInset && (layer.left !== undefined || layer.top !== undefined)
      ? {
          ...baseInset,
          ...(layer.left !== undefined ? { left: px(0) } : {}),
          ...(layer.top !== undefined ? { top: px(0) } : {}),
        }
      : baseInset;
  return {
    ...style,
    layout: {
      ...style?.layout,
      ...(nextInset !== undefined ? { inset: nextInset } : {}),
      ...(layer.width !== undefined ? { width: { unit: 'px' as const, value: layer.width } } : {}),
      ...(layer.height !== undefined
        ? { height: { unit: 'px' as const, value: layer.height } }
        : {}),
    },
    ...(layer.opacity !== undefined ? { opacity: layer.opacity } : {}),
    ...(hasTranslate || hasScale
      ? {
          transform: {
            ...style?.transform,
            ...(hasTranslate ? { translateX: tx, translateY: ty } : {}),
            ...(effectiveScale !== undefined ? { scale: effectiveScale } : {}),
            ...(layer.scaleX !== undefined ? { scaleX: layer.scaleX } : {}),
            ...(layer.scaleY !== undefined ? { scaleY: layer.scaleY } : {}),
          },
        }
      : {}),
  };
}
