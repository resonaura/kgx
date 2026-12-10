/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { px, type UiStyleSpec } from '@kazumigx/ir';
import type { ImperativeLayerValues } from './host.js';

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
  const hasScale =
    layer.scale !== undefined || layer.scaleX !== undefined || layer.scaleY !== undefined;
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
            ...(layer.scale !== undefined ? { scale: layer.scale } : {}),
            ...(layer.scaleX !== undefined ? { scaleX: layer.scaleX } : {}),
            ...(layer.scaleY !== undefined ? { scaleY: layer.scaleY } : {}),
          },
        }
      : {}),
  };
}
