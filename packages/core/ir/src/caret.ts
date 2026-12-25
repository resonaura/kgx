/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { colorToken, type ColorValue } from './geometry.js';

/** How the text caret is shaped and coloured. */
export type CaretVariant = 'plain' | 'glow' | 'prismatic';

/** How the caret's opacity changes over time. */
export type CaretAnimation = 'pulse' | 'blink' | 'steady';

/** Default alpha of the theme-derived text selection wash. */
export const DEFAULT_SELECTION_ALPHA = 0.35;

/** Theme-derived text selection wash: the accent at {@link DEFAULT_SELECTION_ALPHA}. */
export const DEFAULT_SELECTION_COLOR: ColorValue = colorToken('accent', DEFAULT_SELECTION_ALPHA);

/** What the size of a caret goes by: the letters beside it, or the height of their line. */
export type CaretFit = 'text' | 'line';

/**
 * Caret shape, glow, gradient and animation overrides. Colours accept structured `ColorValue`s or
 * CSS strings. Values that are invalid at runtime are ignored, matching the native parser.
 */
export interface CaretStyleSpec {
  /** `"glow"` adds a soft halo to the default plain bar; `"prismatic"` rotates an iridescent Oklab gradient. */
  readonly variant?: CaretVariant;
  /** `"text"` (default) makes the caret taller and thicker beside bigger letters. */
  readonly fit?: CaretFit;
  /** Bar colour; falls back to the theme's text colour (native) or accent for prismatic (DOM). */
  readonly color?: ColorValue | string;
  /** Halo colour; defaults to the resolved bar colour. */
  readonly glowColor?: ColorValue | string;
  /** Halo spread in pixels. Defaults to 6. */
  readonly glowRadius?: number;
  /** Halo opacity multiplier (0 hides the halo). Defaults to 0.55. */
  readonly glowIntensity?: number;
  /** Caret bar width in pixels, beside letters of 14 with `fit: "text"`. Defaults to 2. */
  readonly width?: number;
  /** Corner radius in pixels; omitted rounds into a pill (`width / 2`). */
  readonly radius?: number;
  /** `"pulse"` (default) is a soft opacity breath; `"blink"` is hard on/off; `"steady"` is static. */
  readonly animation?: CaretAnimation;
  /** Full pulse/blink period in milliseconds. Defaults to 1060. */
  readonly periodMs?: number;
  /** Lowest opacity reached by `pulse`. Defaults to 0. */
  readonly minOpacity?: number;
  /** One full prismatic hue rotation in milliseconds. Defaults to 2400. */
  readonly cycleMs?: number;
  /** Starting prismatic hue in degrees. Defaults to 210. */
  readonly hueStart?: number;
  /** Hue difference between the prismatic gradient stops. Defaults to 140. */
  readonly hueSpan?: number;
  /** Saturation (0..1) mapped to OKLCH chroma for the prismatic gradient. Defaults to 0.85. */
  readonly saturation?: number;
  /** OKLCH lightness override; resolved per dark/light appearance when omitted. */
  readonly lightness?: number;
  /** Prismatic gradient angle in degrees; 180 is top-to-bottom. Defaults to 180. */
  readonly angle?: number;
}

/** Caret style resolved against native defaults (`crates/engine/packages/native/src/caret.rs`). */
export interface ResolvedCaretStyle {
  readonly variant: CaretVariant;
  readonly fit: CaretFit;
  readonly color?: ColorValue | string;
  readonly glowColor?: ColorValue | string;
  readonly glowRadius: number;
  readonly glowIntensity: number;
  readonly width: number;
  readonly radius?: number;
  readonly animation: CaretAnimation;
  readonly periodMs: number;
  readonly minOpacity: number;
  readonly cycleMs: number;
  readonly hueStart: number;
  readonly hueSpan: number;
  readonly saturation: number;
  readonly lightness?: number;
  readonly angle: number;
}

/** Shared defaults with the native engine: a plain, text-coloured pulse caret. */
export const DEFAULT_CARET_STYLE: ResolvedCaretStyle = Object.freeze({
  variant: 'plain',
  fit: 'text',
  glowRadius: 6,
  glowIntensity: 0.55,
  width: 2,
  animation: 'pulse',
  periodMs: 1060,
  minOpacity: 0,
  cycleMs: 2400,
  hueStart: 240,
  hueSpan: -160,
  saturation: 0.85,
  angle: 180,
});

type NumericKey =
  | 'glowRadius'
  | 'glowIntensity'
  | 'width'
  | 'radius'
  | 'periodMs'
  | 'minOpacity'
  | 'cycleMs'
  | 'hueSpan'
  | 'saturation'
  | 'lightness';

const RANGES: Readonly<Record<NumericKey, readonly [number, number]>> = {
  glowRadius: [0, 64],
  glowIntensity: [0, 2],
  width: [0.5, 32],
  radius: [0, 64],
  periodMs: [100, 60_000],
  minOpacity: [0, 1],
  cycleMs: [200, 60_000],
  hueSpan: [-360, 360],
  saturation: [0, 1],
  lightness: [0, 1],
};

function normalizeKey(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const key = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return key.length > 0 ? key : undefined;
}

/** Normalizes a variant name (tolerant of case and spacing), or `undefined` when unknown. */
export function normalizeCaretVariant(value: unknown): CaretVariant | undefined {
  switch (normalizeKey(value)) {
    case 'plain':
    case 'solid':
    case 'bar':
      return 'plain';
    case 'glow':
    case 'glowing':
      return 'glow';
    case 'prismatic':
    case 'prism':
    case 'iridescent':
    case 'rainbow':
      return 'prismatic';
    default:
      return undefined;
  }
}

/** Normalizes an animation name (tolerant of case and spacing), or `undefined` when unknown. */
export function normalizeCaretAnimation(value: unknown): CaretAnimation | undefined {
  switch (normalizeKey(value)) {
    case 'pulse':
    case 'breathe':
    case 'breathing':
      return 'pulse';
    case 'blink':
    case 'hardblink':
    case 'strobe':
      return 'blink';
    case 'steady':
    case 'solid':
    case 'static':
    case 'none':
      return 'steady';
    default:
      return undefined;
  }
}

/** Normalizes what a caret goes by, or `undefined` when unknown. */
export function normalizeCaretFit(value: unknown): CaretFit | undefined {
  const key = normalizeKey(value);
  return key === 'text' || key === 'line' ? key : undefined;
}

/** The letters that `width`, `radius` and `glowRadius` are given for. */
const FIT_FONT_SIZE = 14;
/** Of the letters, from the top of the tallest to the bottom of the lowest. */
const FIT_HEIGHT = 1.25;

export interface FittedCaret {
  /** What to multiply the width, the radius and the glow with. */
  readonly scale: number;
  /** The space above the caret in its line. */
  readonly rise: number;
  readonly height: number;
}

/** The size of a caret beside letters of a size. The engine has the same in `caret.rs`. */
export function fitCaret(fit: CaretFit, fontSize: number, lineHeight: number): FittedCaret {
  if (fit === 'line') return { scale: 1, rise: 0, height: lineHeight };
  const height = Math.min(fontSize * FIT_HEIGHT, lineHeight);
  return {
    scale: Math.min(16, Math.max(0.5, fontSize / FIT_FONT_SIZE)),
    rise: (lineHeight - height) / 2,
    height,
  };
}

function isColorValue(value: unknown): value is ColorValue {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return false;
  const kind = value.kind;
  return (
    kind === 'rgba' ||
    kind === 'oklch' ||
    kind === 'token' ||
    kind === 'mix' ||
    kind === 'transparent' ||
    kind === 'current'
  );
}

function readColor(value: unknown): ColorValue | string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return isColorValue(value) ? value : undefined;
}

function readNumber(value: unknown, range: readonly [number, number]): number | undefined {
  return typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= range[0] &&
    value <= range[1]
    ? value
    : undefined;
}

function readAngle(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return ((value % 360) + 360) % 360;
}

/**
 * Merges caret style layers over {@link DEFAULT_CARET_STYLE}; later layers win. Invalid runtime
 * values (unknown enum names, non-finite or out-of-range numbers, empty colours) are ignored.
 */
export function mergeCaretStyle(
  ...layers: ReadonlyArray<CaretStyleSpec | undefined>
): ResolvedCaretStyle {
  let variant = DEFAULT_CARET_STYLE.variant;
  let fit = DEFAULT_CARET_STYLE.fit;
  let color = DEFAULT_CARET_STYLE.color;
  let glowColor = DEFAULT_CARET_STYLE.glowColor;
  let glowRadius = DEFAULT_CARET_STYLE.glowRadius;
  let glowIntensity = DEFAULT_CARET_STYLE.glowIntensity;
  let width = DEFAULT_CARET_STYLE.width;
  let radius = DEFAULT_CARET_STYLE.radius;
  let animation = DEFAULT_CARET_STYLE.animation;
  let periodMs = DEFAULT_CARET_STYLE.periodMs;
  let minOpacity = DEFAULT_CARET_STYLE.minOpacity;
  let cycleMs = DEFAULT_CARET_STYLE.cycleMs;
  let hueStart = DEFAULT_CARET_STYLE.hueStart;
  let hueSpan = DEFAULT_CARET_STYLE.hueSpan;
  let saturation = DEFAULT_CARET_STYLE.saturation;
  let lightness = DEFAULT_CARET_STYLE.lightness;
  let angle = DEFAULT_CARET_STYLE.angle;

  for (const layer of layers) {
    if (typeof layer !== 'object' || layer === null) continue;
    variant = normalizeCaretVariant(layer.variant) ?? variant;
    animation = normalizeCaretAnimation(layer.animation) ?? animation;
    fit = normalizeCaretFit(layer.fit) ?? fit;
    color = readColor(layer.color) ?? color;
    glowColor = readColor(layer.glowColor) ?? glowColor;
    glowRadius = readNumber(layer.glowRadius, RANGES.glowRadius) ?? glowRadius;
    glowIntensity = readNumber(layer.glowIntensity, RANGES.glowIntensity) ?? glowIntensity;
    width = readNumber(layer.width, RANGES.width) ?? width;
    radius = readNumber(layer.radius, RANGES.radius) ?? radius;
    periodMs = readNumber(layer.periodMs, RANGES.periodMs) ?? periodMs;
    minOpacity = readNumber(layer.minOpacity, RANGES.minOpacity) ?? minOpacity;
    cycleMs = readNumber(layer.cycleMs, RANGES.cycleMs) ?? cycleMs;
    hueStart = readAngle(layer.hueStart) ?? hueStart;
    hueSpan = readNumber(layer.hueSpan, RANGES.hueSpan) ?? hueSpan;
    saturation = readNumber(layer.saturation, RANGES.saturation) ?? saturation;
    lightness = readNumber(layer.lightness, RANGES.lightness) ?? lightness;
    angle = readAngle(layer.angle) ?? angle;
  }

  return {
    variant,
    fit,
    animation,
    glowRadius,
    glowIntensity,
    width,
    periodMs,
    minOpacity,
    cycleMs,
    hueStart,
    hueSpan,
    saturation,
    angle,
    ...(color !== undefined ? { color } : {}),
    ...(glowColor !== undefined ? { glowColor } : {}),
    ...(radius !== undefined ? { radius } : {}),
    ...(lightness !== undefined ? { lightness } : {}),
  };
}
