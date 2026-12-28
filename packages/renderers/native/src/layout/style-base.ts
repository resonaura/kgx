/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StyleDesc } from '@kgx/react';
import {
  borderSide,
  DEFAULT_EMOJI_FONT_FAMILY,
  type BorderSide,
  type BorderSpec,
  type CornerRadius,
  type LayoutStyle,
  type TypographyStyle,
  type UiStyleSpec,
} from '@kgx/ir';
import { resolveColorToCss, resolveLengthToPx, type RenderContext } from '@kgx/host';
import { resolveKgxFontFamily } from '../typography/font.js';

type MutableStyleDesc = { -readonly [K in keyof StyleDesc]: StyleDesc[K] };

const numericPx = (val: number | `${number}%` | 'auto' | undefined): number | undefined =>
  typeof val === 'number' ? val : undefined;

const BORDER_SIDES = [
  ['top', 'borderTopWidth', 'borderTopColor'],
  ['right', 'borderRightWidth', 'borderRightColor'],
  ['bottom', 'borderBottomWidth', 'borderBottomColor'],
  ['left', 'borderLeftWidth', 'borderLeftColor'],
] as const satisfies readonly (readonly [
  BorderSide,
  'borderTopWidth' | 'borderRightWidth' | 'borderBottomWidth' | 'borderLeftWidth',
  'borderTopColor' | 'borderRightColor' | 'borderBottomColor' | 'borderLeftColor',
])[];

/**
 * Compiles layout, typography, corners, borders, and opacity directly into a native `StyleDesc`,
 * bypassing intermediate `UiNode` and `ReactNativeRenderer` allocations.
 */
export function applyDirectBaseStyle(
  resolved: UiStyleSpec,
  context: RenderContext,
  target: MutableStyleDesc,
): void {
  if (resolved.layout) applyDirectLayout(resolved.layout, context, target);
  if (resolved.typography) applyDirectTypography(resolved.typography, context, target);
  if (resolved.corners) applyDirectCorners(resolved.corners, target);
  if (resolved.border) applyDirectBorder(resolved.border, context, target);
  if (resolved.opacity !== undefined) target.opacity = resolved.opacity;
}

function applyDirectLayout(
  layout: LayoutStyle,
  context: RenderContext,
  target: MutableStyleDesc,
): void {
  const { viewport } = context;
  if (layout.direction) target.flexDirection = layout.direction;
  if (layout.writingDirection) target.direction = layout.writingDirection;
  if (layout.wrap) target.flexWrap = layout.wrap;
  if (layout.alignItems) {
    target.alignItems =
      layout.alignItems === 'start'
        ? 'flex-start'
        : layout.alignItems === 'end'
          ? 'flex-end'
          : layout.alignItems;
  }
  if (layout.justifyContent) {
    target.justifyContent =
      layout.justifyContent === 'start'
        ? 'flex-start'
        : layout.justifyContent === 'end'
          ? 'flex-end'
          : layout.justifyContent === 'between'
            ? 'space-between'
            : layout.justifyContent === 'around'
              ? 'space-around'
              : layout.justifyContent === 'evenly'
                ? 'space-evenly'
                : 'center';
  }
  if (layout.gap) {
    const v = numericPx(resolveLengthToPx(layout.gap, viewport));
    if (v !== undefined) target.gap = v;
  }
  if (layout.rowGap) {
    const v = numericPx(resolveLengthToPx(layout.rowGap, viewport));
    if (v !== undefined) target.rowGap = v;
  }
  if (layout.columnGap) {
    const v = numericPx(resolveLengthToPx(layout.columnGap, viewport));
    if (v !== undefined) target.columnGap = v;
  }
  if (layout.width) target.width = resolveLengthToPx(layout.width, viewport);
  if (layout.minWidth) target.minWidth = resolveLengthToPx(layout.minWidth, viewport);
  if (layout.maxWidth) target.maxWidth = resolveLengthToPx(layout.maxWidth, viewport);
  if (layout.height) target.height = resolveLengthToPx(layout.height, viewport);
  if (layout.minHeight) target.minHeight = resolveLengthToPx(layout.minHeight, viewport);
  if (layout.maxHeight) target.maxHeight = resolveLengthToPx(layout.maxHeight, viewport);
  if (layout.padding) {
    const pt = numericPx(resolveLengthToPx(layout.padding.top, viewport));
    const pr = numericPx(resolveLengthToPx(layout.padding.right, viewport));
    const pb = numericPx(resolveLengthToPx(layout.padding.bottom, viewport));
    const pl = numericPx(resolveLengthToPx(layout.padding.left, viewport));
    if (pt !== undefined) target.paddingTop = pt;
    if (pr !== undefined) target.paddingRight = pr;
    if (pb !== undefined) target.paddingBottom = pb;
    if (pl !== undefined) target.paddingLeft = pl;
  }
  if (layout.margin) {
    const mt = numericPx(resolveLengthToPx(layout.margin.top, viewport));
    const mr = numericPx(resolveLengthToPx(layout.margin.right, viewport));
    const mb = numericPx(resolveLengthToPx(layout.margin.bottom, viewport));
    const ml = numericPx(resolveLengthToPx(layout.margin.left, viewport));
    if (mt !== undefined) target.marginTop = mt;
    if (mr !== undefined) target.marginRight = mr;
    if (mb !== undefined) target.marginBottom = mb;
    if (ml !== undefined) target.marginLeft = ml;
  }
  if (layout.position === 'sticky') {
    target.position = 'sticky';
  } else if (layout.position === 'absolute' || layout.position === 'fixed') {
    target.position = 'absolute';
  } else if (layout.position) {
    target.position = 'relative';
  }
  if (layout.inset) {
    if (layout.inset.top) {
      const d = resolveLengthToPx(layout.inset.top, viewport);
      if (d !== 'auto') target.top = d;
    }
    if (layout.inset.right) {
      const d = resolveLengthToPx(layout.inset.right, viewport);
      if (d !== 'auto') target.right = d;
    }
    if (layout.inset.bottom) {
      const d = resolveLengthToPx(layout.inset.bottom, viewport);
      if (d !== 'auto') target.bottom = d;
    }
    if (layout.inset.left) {
      const d = resolveLengthToPx(layout.inset.left, viewport);
      if (d !== 'auto') target.left = d;
    }
  }
  if (layout.overflow === 'hidden' || layout.overflow === 'visible') {
    target.overflow = layout.overflow;
  } else if (layout.overflow === 'auto' || layout.overflow === 'scroll') {
    target.overflow = 'scroll';
  }
  if (layout.alignSelf) {
    target.alignSelf =
      layout.alignSelf === 'start'
        ? 'flex-start'
        : layout.alignSelf === 'end'
          ? 'flex-end'
          : layout.alignSelf;
  } else if (layout.width?.unit === 'min-content') {
    target.alignSelf = 'flex-start';
  }
  if (layout.flexGrow !== undefined) target.flexGrow = layout.flexGrow;
  if (layout.flexShrink !== undefined) target.flexShrink = layout.flexShrink;
  if (layout.aspectRatio !== undefined) target.aspectRatio = layout.aspectRatio;
}

function applyDirectTypography(
  typography: TypographyStyle,
  context: RenderContext,
  target: MutableStyleDesc,
): void {
  const { theme } = context;
  let rawFamily: string | undefined;
  if (typography.fontFamilyName) {
    rawFamily = typography.fontFamilyName;
  } else if (typography.fontFamily) {
    rawFamily =
      typography.fontFamily === 'emoji'
        ? (theme.palette.fontFamilies.emoji ?? DEFAULT_EMOJI_FONT_FAMILY)
        : theme.palette.fontFamilies[typography.fontFamily];
  }
  const kgxFont = resolveKgxFontFamily(
    typography.fontFamily,
    typography.fontFamilyName,
    rawFamily,
    theme.palette.fontFamilies,
  );
  if (kgxFont !== undefined) target.fontFamily = kgxFont;
  if (typography.size !== undefined) target.fontSize = typography.size;
  if (typography.lineHeight !== undefined) {
    target.lineHeight =
      typography.lineHeight <= 4
        ? Math.round((target.fontSize ?? 14) * typography.lineHeight)
        : typography.lineHeight;
  }
  if (typography.weight !== undefined) {
    const w = typography.weight;
    target.fontWeight = w >= 700 ? '700' : w >= 600 ? '600' : w >= 500 ? '500' : '400';
  }
  if (typography.italic !== undefined) target.fontStyle = typography.italic ? 'italic' : 'normal';
  if (typography.decoration) target.textDecoration = typography.decoration;
  if (typography.letterSpacing !== undefined) {
    target.letterSpacing = Number((typography.letterSpacing * (target.fontSize ?? 14)).toFixed(2));
  }
  if (typography.align) target.textAlign = typography.align;
  if (typography.color) target.color = resolveColorToCss(typography.color, theme, false);
}

function applyDirectCorners(corners: CornerRadius, target: MutableStyleDesc): void {
  target.borderTopLeftRadius = corners.topLeft;
  target.borderTopRightRadius = corners.topRight;
  target.borderBottomRightRadius = corners.bottomRight;
  target.borderBottomLeftRadius = corners.bottomLeft;
}

function applyDirectBorder(
  border: BorderSpec,
  context: RenderContext,
  target: MutableStyleDesc,
): void {
  if (border.style === 'none') return;
  const { theme } = context;
  if (border.width > 0) {
    target.borderWidth = border.width;
    // The engine draws no dots, and dashes are the nearest to them.
    if (border.style !== undefined && border.style !== 'solid') target.borderStyle = 'dashed';
    target.borderColor = resolveColorToCss(border.color, theme, false);
  }
  if (border.sides) {
    for (const [side, widthKey, colorKey] of BORDER_SIDES) {
      if (!border.sides[side]) continue;
      const { width, color } = borderSide(border, side);
      target[widthKey] = width;
      target[colorKey] = resolveColorToCss(color, theme, false);
    }
  }
}
