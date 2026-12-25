/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import {
  resolveColorToCss,
  resolveColorToSrgb,
  resolvePaintColorToCss,
  type RenderContext,
} from '@kgx/host';
import { mergeCaretStyle, type CaretAnimation, type CaretVariant, type ColorValue } from '@kgx/ir';

const PRISMATIC_MAX_CHROMA = 0.3;

/** Outer-to-inner halo shells: `(share of glow radius, share of glow opacity)`. */
const GLOW_LAYERS: readonly (readonly [number, number])[] = [
  [1, 0.06],
  [0.72, 0.09],
  [0.45, 0.13],
  [0.22, 0.18],
];

/** CSS paint values shared by every custom DOM caret overlay. */
export interface DomCaretAppearance {
  readonly variant: CaretVariant;
  readonly animation: CaretAnimation;
  readonly width: number;
  readonly radius: number;
  readonly background: string;
  readonly boxShadow: string;
  readonly prismaticGradient: string | null;
  readonly glowRadius: number;
  readonly glowIntensity: number;
  readonly periodMs: number;
  readonly minOpacity: number;
  readonly cycleMs: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function numberText(value: number): string {
  return String(Number(value.toFixed(4)));
}

function hueText(value: number): string {
  return numberText(((value % 360) + 360) % 360);
}

function withAlpha(
  color: ColorValue | string,
  theme: RenderContext['theme'],
  multiplier: number,
): string {
  const clamped = clamp(multiplier, 0, 1);
  if (typeof color === 'string') {
    const trimmed = color.trim();
    return trimmed.length > 0
      ? `color-mix(in srgb, ${trimmed} ${numberText(clamped * 100)}%, transparent)`
      : 'transparent';
  }
  const [red, green, blue, alpha] = resolveColorToSrgb(color, theme);
  return `rgba(${red}, ${green}, ${blue}, ${numberText(clamp(alpha * clamped, 0, 1))})`;
}

/** Resolves the provider's caret tokens/props into CSS paint for the DOM overlay. */
export function resolveDomCaretAppearance(context: RenderContext, scale = 1): DomCaretAppearance {
  const { theme } = context;
  const style = mergeCaretStyle(context.caret);
  const caret = {
    ...style,
    width: style.width * scale,
    glowRadius: style.glowRadius * scale,
    ...(style.radius === undefined ? {} : { radius: style.radius * scale }),
  };
  const light = theme.mode === 'light';
  const radius = caret.radius ?? caret.width * 0.5;
  const color = caret.color ?? theme.color('textPrimary');
  const background =
    typeof color === 'string'
      ? resolvePaintColorToCss(color, theme, true)
      : resolveColorToCss(color, theme, true);

  let prismaticGradient: string | null = null;
  if (caret.variant === 'prismatic') {
    const lightness = caret.lightness ?? (light ? 0.48 : 0.78);
    const bottomLightness = clamp(lightness * 0.9, 0.05, 1);
    const chroma = clamp(caret.saturation, 0, 1) * PRISMATIC_MAX_CHROMA;
    const topHue = hueText(caret.hueStart);
    const bottomHue = hueText(caret.hueStart + caret.hueSpan);
    prismaticGradient = `linear-gradient(${hueText(caret.angle)}deg, oklch(${numberText(lightness)} ${numberText(chroma)} ${topHue}) 0%, oklch(${numberText(bottomLightness)} ${numberText(chroma)} ${bottomHue}) 100%)`;
  }

  const glowColor = caret.glowColor ?? color;
  const boxShadow =
    caret.variant === 'glow' && caret.glowRadius > 0 && caret.glowIntensity > 0
      ? GLOW_LAYERS.map(
          ([share, weight]) =>
            `0 0 0 ${numberText(caret.glowRadius * share)}px ${withAlpha(glowColor, theme, caret.glowIntensity * weight)}`,
        ).join(', ')
      : 'none';

  return {
    variant: caret.variant,
    animation: caret.animation,
    width: caret.width,
    radius,
    background,
    boxShadow,
    prismaticGradient,
    glowRadius: caret.glowRadius,
    glowIntensity: caret.glowIntensity,
    periodMs: caret.periodMs,
    minOpacity: caret.minOpacity,
    cycleMs: caret.cycleMs,
  };
}
