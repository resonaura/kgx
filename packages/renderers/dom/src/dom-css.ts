/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Typography and per-side border CSS for the React DOM renderer.
 */

import type * as React from 'react';
import {
  borderSide,
  DEFAULT_EMOJI_FONT_FAMILY,
  type BorderSide,
  type BorderSpec,
  type TypographyStyle,
  type UiStyleSpec,
  type UiTheme,
} from '@kgx/ir';
import { namedFontStack, resolveColorToCss, type RenderContext } from '@kgx/host';
import type { ResolvedShaderBackdrop } from './shader/index.js';

export const EMPTY_STYLE: UiStyleSpec = {};

export interface CompiledReactCss {
  readonly style: React.CSSProperties;
  readonly shaderId?: string;
  readonly shaderBackdrop?: ResolvedShaderBackdrop;
}

const reactCssCache = new WeakMap<RenderContext, WeakMap<UiStyleSpec, CompiledReactCss>>();

/** Caches compiled React CSS by `(RenderContext, UiStyleSpec)` identity with zero leak risk. */
export function cachedReactCss(
  context: RenderContext,
  style: UiStyleSpec,
  compute: () => CompiledReactCss,
): CompiledReactCss {
  let byStyle = reactCssCache.get(context);
  const hit = byStyle?.get(style);
  if (hit !== undefined) return hit;
  const result = compute();
  if (!byStyle) {
    byStyle = new WeakMap();
    reactCssCache.set(context, byStyle);
  }
  byStyle.set(style, result);
  return result;
}

/**
 * A size of the design in a page where 16 is the usual one. A person who sets larger letters in
 * the browser gets them, and `textScale` of the adaptive environment says by how much.
 */
const fontRem = (size: number): string => `${size / 16}rem`;

export function applyTypographyCss(
  typography: TypographyStyle,
  theme: UiTheme,
  target: React.CSSProperties,
): void {
  if (typography.fontFamilyName) {
    target.fontFamily = namedFontStack(typography.fontFamilyName, theme.palette.fontFamilies.sans);
  } else if (typography.fontFamily) {
    target.fontFamily =
      typography.fontFamily === 'emoji'
        ? (theme.palette.fontFamilies.emoji ?? DEFAULT_EMOJI_FONT_FAMILY)
        : theme.palette.fontFamilies[typography.fontFamily];
  }
  if (typography.size !== undefined) target.fontSize = fontRem(typography.size);
  if (typography.lineHeight !== undefined) target.lineHeight = typography.lineHeight;
  if (typography.weight !== undefined) target.fontWeight = typography.weight;
  if (typography.italic !== undefined) target.fontStyle = typography.italic ? 'italic' : 'normal';
  if (typography.decoration) target.textDecorationLine = typography.decoration;
  if (typography.letterSpacing !== undefined) {
    target.letterSpacing = `${typography.letterSpacing}em`;
  }
  if (typography.align) target.textAlign = typography.align;
  if (typography.uppercase) target.textTransform = 'uppercase';
  if (typography.color) target.color = resolveColorToCss(typography.color, theme);
  if (typography.whiteSpace) target.whiteSpace = typography.whiteSpace;
  if (typography.truncate || typography.maxLines === 1) {
    target.whiteSpace = 'nowrap';
    target.overflow = 'hidden';
    target.textOverflow = 'ellipsis';
  } else if (typography.maxLines !== undefined) {
    target.display = '-webkit-box';
    target.WebkitBoxOrient = 'vertical';
    target.WebkitLineClamp = typography.maxLines;
    target.overflow = 'hidden';
  }
  if (typography.tabularNums) {
    target.fontVariantNumeric = 'tabular-nums';
  }
  if (typography.shadows && typography.shadows.length > 0) {
    target.textShadow = typography.shadows
      .map(
        (s) =>
          `${s.offsetX}px ${s.offsetY}px ${s.blurRadius}px ${resolveColorToCss(s.color, theme)}`,
      )
      .join(', ');
  }
}

const BORDER_SIDES = [
  ['top', 'borderTop'],
  ['right', 'borderRight'],
  ['bottom', 'borderBottom'],
  ['left', 'borderLeft'],
] as const satisfies readonly (readonly [BorderSide, keyof React.CSSProperties])[];

/** Per-side overrides as CSS longhands, after the shared `border` shorthand. */
export function applyBorderSidesCss(
  border: BorderSpec,
  theme: UiTheme,
  target: React.CSSProperties,
): void {
  if (!border.sides || border.style === 'none') return;
  for (const [side, key] of BORDER_SIDES) {
    if (!border.sides[side]) continue;
    const { width, color } = borderSide(border, side);
    target[key] = `${width}px ${border.style ?? 'solid'} ${resolveColorToCss(color, theme)}`;
  }
}
