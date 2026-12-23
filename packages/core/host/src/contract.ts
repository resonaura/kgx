/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import {
  DEFAULT_SELECTION_ALPHA,
  colorToken,
  type CaretStyleSpec,
  type ColorValue,
  type LengthValue,
  type SemanticColorToken,
  type ViewportMetrics,
} from '@kgx/ir';
import type { ShaderRegistry } from '@kgx/ir';
import type { UiNode, UiTheme } from '@kgx/ir';
import type { Theme, ThemeAppearance } from '@kgx/ir';
import type { OverscrollSpec } from './host-scroll.js';

export type RendererTarget = 'react-dom' | 'react-native' | 'native-ir';

export interface RenderContext {
  readonly theme: UiTheme;
  readonly viewport: ViewportMetrics;
  readonly shaderRegistry: ShaderRegistry;
  /** Caret shape, glow, gradient and animation resolved by the theme provider. */
  readonly caret?: CaretStyleSpec;
  /** Text selection wash for this subtree; defaults to the theme accent at 35% alpha. */
  readonly selectionColor?: ColorValue | string;
  /**
   * The width `sm`…`2xl` style values answer to inside an adaptive container. It is the start of
   * the container's breakpoint, so it changes when a style could change and not on every pixel.
   * Without one, styles answer to the viewport.
   */
  readonly responsiveWidth?: number;
  /** How scroll surfaces in this subtree move past their edges; `false` stops hard. */
  readonly overscroll?: OverscrollSpec | false;
}

/** The width responsive style values resolve against. */
export function responsiveWidth(
  context: Pick<RenderContext, 'responsiveWidth' | 'viewport'>,
): number {
  return context.responsiveWidth ?? context.viewport.width;
}

/**
 * Common OOP renderer contract implemented by Web/React DOM, React Native,
 * and Native (Rust wgpu/Taffy & C++ Skia/Yoga) backends.
 */
export interface UiRenderer<TOutput> {
  readonly target: RendererTarget;
  render(node: UiNode, context: RenderContext): TOutput;
}

/** Converts an OKLCH color to sRGB `[0..255, 0..255, 0..255, 0..1]`. */
export function oklchToSrgb(
  l: number,
  c: number,
  hDeg: number,
  alpha: number,
): readonly [number, number, number, number] {
  const hRad = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b = c * Math.sin(hRad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;

  const rLin = +4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const gLin = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const bLin = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

  const toGamma = (v: number): number => {
    const clamped = Math.max(0, Math.min(1, v));
    const srgb =
      clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
    return Math.round(srgb * 255);
  };

  return [toGamma(rLin), toGamma(gLin), toGamma(bLin), Math.max(0, Math.min(1, alpha))];
}

/** Resolves any `ColorValue` to 8-bit sRGB + alpha `[r(0..255), g(0..255), b(0..255), a(0..1)]`. */
export function resolveColorToSrgb(
  color: ColorValue,
  theme: UiTheme,
): readonly [number, number, number, number] {
  switch (color.kind) {
    case 'rgba':
      return [
        Math.round(Math.max(0, Math.min(255, color.r))),
        Math.round(Math.max(0, Math.min(255, color.g))),
        Math.round(Math.max(0, Math.min(255, color.b))),
        Math.max(0, Math.min(1, color.a)),
      ];
    case 'oklch':
      return oklchToSrgb(color.l, color.c, color.h, color.a);
    case 'token': {
      const base = resolveColorToSrgb(theme.color(color.name), theme);
      const nextAlpha = color.alpha !== undefined ? color.alpha : base[3];
      return [base[0], base[1], base[2], Math.max(0, Math.min(1, nextAlpha))];
    }
    case 'mix': {
      const first = resolveColorToSrgb(color.base, theme);
      const second = resolveColorToSrgb(color.target, theme);
      const t = Math.max(0, Math.min(1, color.ratio));
      const a1 = first[3] * (1 - t);
      const a2 = second[3] * t;
      const outA = a1 + a2;
      if (outA <= 1e-6) return [0, 0, 0, 0];
      return [
        Math.round(Math.max(0, Math.min(255, (first[0] * a1 + second[0] * a2) / outA))),
        Math.round(Math.max(0, Math.min(255, (first[1] * a1 + second[1] * a2) / outA))),
        Math.round(Math.max(0, Math.min(255, (first[2] * a1 + second[2] * a2) / outA))),
        Number(Math.min(1, Math.max(0, outA)).toFixed(4)),
      ];
    }
    case 'transparent':
      return [0, 0, 0, 0];
    case 'current':
      return resolveColorToSrgb(theme.color('textPrimary'), theme);
  }
}

/** How much of what is behind glass a person still sees who asked for less transparency. */
const SOLID_GLASS = 0.94;

/**
 * The colour of glass for a person who asked for less transparency: its tint, nearly opaque. The
 * same in every renderer, because a tint that stays thin over nothing blurred cannot be read on.
 */
export function solidGlassCss(color: ColorValue, theme: UiTheme): string {
  const [r, g, b, a] = resolveColorToSrgb(color, theme);
  return `rgba(${r}, ${g}, ${b}, ${Number(Math.max(a, SOLID_GLASS).toFixed(3))})`;
}

/**
 * Resolves any `ColorValue` into normalized `[r, g, b, a]` (`0..1` float32 tuple)
 * for Rust `wgpu` / C++ Skia shader uniforms and vertex buffers.
 */
export function resolveColorToRgbaTuple(
  color: ColorValue,
  theme: UiTheme,
): readonly [number, number, number, number] {
  const [r, g, b, a] = resolveColorToSrgb(color, theme);
  return [
    Number((r / 255).toFixed(4)),
    Number((g / 255).toFixed(4)),
    Number((b / 255).toFixed(4)),
    Number(a.toFixed(4)),
  ];
}

/** Resolves any `ColorValue` into a CSS / React Native color string. */
export function resolveColorToCss(
  color: ColorValue,
  theme: UiTheme,
  allowModernOklch = true,
): string {
  if (color.kind === 'transparent') return 'transparent';
  if (color.kind === 'current') {
    return allowModernOklch
      ? 'currentColor'
      : resolveColorToCss(theme.color('textPrimary'), theme, false);
  }
  if (color.kind === 'oklch' && allowModernOklch) {
    return `oklch(${color.l} ${color.c} ${color.h} / ${color.a})`;
  }
  const [r, g, b, a] = resolveColorToSrgb(color, theme);
  if (a >= 0.999) {
    return `rgb(${r}, ${g}, ${b})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
}

const OKLCH = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/g;

/**
 * The same CSS with every `oklch()` colour written as `rgb()`, for a platform that reads only
 * that. Shared components write colours for a browser, also into drawings and shadows.
 */
export function toSrgbCss(css: string): string {
  return css.replace(OKLCH, (_, l: string, c: string, h: string, alpha = '1') => {
    const [r, g, b, a] = oklchToSrgb(Number(l), Number(c), Number(h), Number(alpha));
    return a >= 0.999 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
  });
}

/**
 * Resolves a caret/selection paint colour given as a structured `ColorValue` or a CSS string.
 * Empty strings fall back to the primary text colour.
 */
export function resolvePaintColorToCss(
  color: ColorValue | string,
  theme: UiTheme,
  allowModernOklch = true,
): string {
  if (typeof color === 'string') {
    const trimmed = color.trim();
    if (trimmed.length > 0) return trimmed;
    return resolveColorToCss(theme.color('textPrimary'), theme, allowModernOklch);
  }
  return resolveColorToCss(color, theme, allowModernOklch);
}

/**
 * Resolves the HTML/DOM caret colour: explicit caret colour, else the theme accent for a
 * prismatic caret, else the primary text colour. (Native paints full glow/prismatic animation.)
 */
export function resolveCaretCssColor(
  caret: CaretStyleSpec | undefined,
  theme: UiTheme,
  allowModernOklch = true,
): string {
  if (caret?.color !== undefined) {
    return resolvePaintColorToCss(caret.color, theme, allowModernOklch);
  }
  const token = caret?.variant === 'prismatic' ? 'accent' : 'textPrimary';
  return resolveColorToCss(theme.color(token), theme, allowModernOklch);
}

/** Resolves the text selection wash colour; defaults to the theme accent at 35% alpha. */
export function resolveSelectionCssColor(
  selection: ColorValue | string | undefined,
  theme: UiTheme,
  allowModernOklch = false,
): string {
  return resolvePaintColorToCss(
    selection ?? colorToken('accent', DEFAULT_SELECTION_ALPHA),
    theme,
    allowModernOklch,
  );
}

function camelToKebab(token: string): string {
  return token.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

/** Exports a resolved `Theme` appearance as `--kgx-*` CSS custom properties. */
export function resolveThemeCssVariables(
  theme: Theme,
  appearance: ThemeAppearance,
): Readonly<Record<string, string>> {
  const resolved = theme.forAppearance(appearance);
  const vars: Record<string, string> = {};
  for (const [token, value] of Object.entries(resolved.palette.colors) as Array<
    [SemanticColorToken, ColorValue]
  >) {
    vars[`--kgx-${camelToKebab(token)}`] = resolveColorToCss(value, resolved, false);
  }
  return vars;
}

/** Resolves a `LengthValue` into CSS string or pixel number. */
export function resolveLengthToCss(length: LengthValue): string | number {
  switch (length.unit) {
    case 'px':
      return `${length.value}px`;
    case 'pct':
      return `${length.value}%`;
    case 'vw':
      return `${length.value}vw`;
    case 'vh':
      return `${length.value}vh`;
    case 'rem':
      return `${length.value}rem`;
    case 'fr':
      return `${length.value}fr`;
    case 'auto':
      return 'auto';
    case 'fill':
      return '100%';
    case 'min-content':
      return 'min-content';
    case 'clamp':
      return `clamp(${resolveLengthToCss(length.min)}, ${resolveLengthToCss(length.preferred)}, ${resolveLengthToCss(length.max)})`;
  }
}

/** Resolves a `LengthValue` into concrete logical pixels for React Native / Rust Taffy / C++ Yoga. */
export function resolveLengthToPx(
  length: LengthValue | undefined,
  viewport: ViewportMetrics,
): number | `${number}%` | 'auto' | undefined {
  if (!length) return undefined;
  switch (length.unit) {
    case 'px':
      return length.value;
    case 'rem':
      return length.value * 16;
    case 'vw':
      return Number(((length.value / 100) * viewport.width).toFixed(2));
    case 'vh':
      return Number(((length.value / 100) * viewport.height).toFixed(2));
    case 'pct':
      return `${length.value}%`;
    case 'fill':
      return '100%';
    case 'fr':
    case 'auto':
    case 'min-content':
      return 'auto';
    case 'clamp': {
      const min =
        typeof resolveLengthToPx(length.min, viewport) === 'number'
          ? (resolveLengthToPx(length.min, viewport) as number)
          : 0;
      const pref =
        typeof resolveLengthToPx(length.preferred, viewport) === 'number'
          ? (resolveLengthToPx(length.preferred, viewport) as number)
          : min;
      const max =
        typeof resolveLengthToPx(length.max, viewport) === 'number'
          ? (resolveLengthToPx(length.max, viewport) as number)
          : pref;
      return Math.max(min, Math.min(max, pref));
    }
  }
}
