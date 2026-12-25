/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { KazumiGXCaretStyle, KazumiGXTheme } from '@kgx/react';
import { colorToken, mergeCaretStyle, type SemanticColorToken } from '@kgx/ir';
import {
  resolveColorToCss,
  resolvePaintColorToCss,
  resolveSelectionCssColor,
  type HostPlaceholderProps,
  type RenderContext,
} from '@kgx/host';

const cache = new WeakMap<RenderContext, KazumiGXTheme>();

function caretStyleFor(context: RenderContext): KazumiGXCaretStyle {
  const caret = mergeCaretStyle(context.caret);
  return {
    variant: caret.variant,
    fit: caret.fit,
    ...(caret.color !== undefined
      ? { color: resolvePaintColorToCss(caret.color, context.theme, false) }
      : {}),
    ...(caret.glowColor !== undefined
      ? { glowColor: resolvePaintColorToCss(caret.glowColor, context.theme, false) }
      : {}),
    glowRadius: caret.glowRadius,
    glowIntensity: caret.glowIntensity,
    width: caret.width,
    ...(caret.radius !== undefined ? { radius: caret.radius } : {}),
    animation: caret.animation,
    periodMs: caret.periodMs,
    minOpacity: caret.minOpacity,
    cycleMs: caret.cycleMs,
    hueStart: caret.hueStart,
    hueSpan: caret.hueSpan,
    saturation: caret.saturation,
    ...(caret.lightness !== undefined ? { lightness: caret.lightness } : {}),
    angle: caret.angle,
  };
}

/**
 * Maps the renderer-neutral `RenderContext` onto the native input `theme` prop. The Rust
 * input/textarea element reads palette colours, selection wash, and caret styling from it.
 */
export function nativeThemeFor(context: RenderContext): KazumiGXTheme {
  const cached = cache.get(context);
  if (cached) return cached;
  const { theme } = context;
  const css = (token: SemanticColorToken): string =>
    resolveColorToCss(colorToken(token), theme, false);
  const textPrimary = css('textPrimary');
  const caretStyle = mergeCaretStyle(context.caret);
  const resolved: KazumiGXTheme = {
    appearance: theme.mode,
    bg: css('background'),
    border: css('border'),
    text: textPrimary,
    textMuted: css('textMuted'),
    textFaint: css('placeholder'),
    textDim: css('textSecondary'),
    accent: css('accent'),
    caret:
      caretStyle.color !== undefined
        ? resolvePaintColorToCss(caretStyle.color, theme, false)
        : textPrimary,
    selection: resolveSelectionCssColor(context.selectionColor, theme, false),
    caretStyle: caretStyleFor(context),
  };
  cache.set(context, resolved);
  return resolved;
}

const hinted = new WeakMap<KazumiGXTheme, Map<string, KazumiGXTheme>>();

/** The theme of a field whose placeholder may have a colour of its own. */
export function fieldThemeFor(
  { placeholderColor }: HostPlaceholderProps,
  context: RenderContext,
): KazumiGXTheme {
  const theme = nativeThemeFor(context);
  if (placeholderColor === undefined) return theme;
  const textFaint = resolveColorToCss(placeholderColor, context.theme, false);
  const known = hinted.get(theme) ?? new Map<string, KazumiGXTheme>();
  hinted.set(theme, known);
  const own = known.get(textFaint) ?? { ...theme, textFaint };
  known.set(textFaint, own);
  return own;
}
