/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import {
  DEFAULT_SELECTION_COLOR,
  mergeCaretStyle,
  normalizeCaretAnimation,
  normalizeCaretVariant,
  type CaretAnimation,
  type CaretStyleSpec,
  type CaretVariant,
  type ColorValue,
  type ResolvedCaretStyle,
} from '@kgx/ir';
import { readToken, type TokenTree } from '@kgx/theme';
import type { DesignState } from './resolve.js';

type MutableCaretLayer = { -readonly [K in keyof CaretStyleSpec]: CaretStyleSpec[K] };

function isColorValue(value: unknown): value is ColorValue {
  return typeof value === 'object' && value !== null && 'kind' in value;
}

function paintColor(value: unknown): ColorValue | string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return isColorValue(value) ? value : undefined;
}

function numberToken(tokens: TokenTree, path: string): number | undefined {
  const value = readToken(tokens, path);
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Reads `caret.*` design tokens into a validated override layer. */
function caretTokenLayer(tokens: TokenTree): CaretStyleSpec {
  const layer: MutableCaretLayer = {};
  const variant: CaretVariant | undefined = normalizeCaretVariant(
    readToken(tokens, 'caret.variant'),
  );
  if (variant) layer.variant = variant;
  const animation: CaretAnimation | undefined = normalizeCaretAnimation(
    readToken(tokens, 'caret.animation'),
  );
  if (animation) layer.animation = animation;

  const color = paintColor(readToken(tokens, 'caret.color'));
  if (color !== undefined) layer.color = color;
  const glowColor = paintColor(readToken(tokens, 'caret.glowColor'));
  if (glowColor !== undefined) layer.glowColor = glowColor;

  const glowRadius = numberToken(tokens, 'caret.glowRadius');
  if (glowRadius !== undefined) layer.glowRadius = glowRadius;
  const glowIntensity = numberToken(tokens, 'caret.glowIntensity');
  if (glowIntensity !== undefined) layer.glowIntensity = glowIntensity;
  const width = numberToken(tokens, 'caret.width');
  if (width !== undefined) layer.width = width;
  const radius = numberToken(tokens, 'caret.radius');
  if (radius !== undefined) layer.radius = radius;
  const periodMs = numberToken(tokens, 'caret.periodMs');
  if (periodMs !== undefined) layer.periodMs = periodMs;
  const minOpacity = numberToken(tokens, 'caret.minOpacity');
  if (minOpacity !== undefined) layer.minOpacity = minOpacity;
  const cycleMs = numberToken(tokens, 'caret.cycleMs');
  if (cycleMs !== undefined) layer.cycleMs = cycleMs;
  const hueStart = numberToken(tokens, 'caret.hueStart');
  if (hueStart !== undefined) layer.hueStart = hueStart;
  const hueSpan = numberToken(tokens, 'caret.hueSpan');
  if (hueSpan !== undefined) layer.hueSpan = hueSpan;
  const saturation = numberToken(tokens, 'caret.saturation');
  if (saturation !== undefined) layer.saturation = saturation;
  const lightness = numberToken(tokens, 'caret.lightness');
  if (lightness !== undefined) layer.lightness = lightness;
  const angle = numberToken(tokens, 'caret.angle');
  if (angle !== undefined) layer.angle = angle;
  return layer;
}

/**
 * Resolves the caret style from the active design's `caret.*` tokens, then explicit provider
 * props, over the native engine defaults.
 */
export function resolveCaretStyleSetting(
  prop: CaretStyleSpec | undefined,
  design: DesignState | undefined,
): ResolvedCaretStyle {
  const tokenLayer = design ? caretTokenLayer(design.resolved.tokens) : undefined;
  return mergeCaretStyle(tokenLayer, prop);
}

/**
 * Resolves the text selection wash: explicit provider prop, then the design's `selection.color`
 * token, then the theme accent at 35% alpha.
 */
export function resolveSelectionColorSetting(
  prop: ColorValue | string | undefined,
  design: DesignState | undefined,
): ColorValue | string {
  const explicit = paintColor(prop);
  if (explicit !== undefined) return explicit;
  const token = design
    ? paintColor(readToken(design.resolved.tokens, 'selection.color'))
    : undefined;
  return token ?? DEFAULT_SELECTION_COLOR;
}
