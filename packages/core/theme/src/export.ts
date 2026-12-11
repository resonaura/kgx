/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { ColorValue, SemanticColorToken, ThemePalette, UiTheme } from '@kgx/ir';
import type { ResolvedTheme } from './resolve.js';
import type { Appearance, DensitySpec, OverlayPolicy } from './theme.js';

export const THEME_DATA_SCHEMA_VERSION = 1 as const;

export interface ExportedColor {
  /** Concrete 8-bit sRGB channels `[r, g, b]` (`0..255`) plus alpha (`0..1`). */
  readonly rgba: readonly [number, number, number, number];
  /** `#rrggbb` when opaque (`a >= 0.999`), or `#rrggbbaa` when translucent. */
  readonly hex: string;
  /** CSS `rgb(...)` or `rgba(...)` string matching `@kgx/host` `resolveColorToCss(..., false)`. */
  readonly css: string;
}

export interface ExportThemeOptions {
  /** Include inline `glsl`/`wgsl` shader source strings inside exported materials (default `false`). */
  readonly includeShaderSources?: boolean;
}

export interface ExportedThemeData {
  readonly schemaVersion: typeof THEME_DATA_SCHEMA_VERSION;
  readonly id: string;
  readonly name: string;
  readonly family: string;
  readonly variant: string | null;
  readonly appearance: Appearance;
  readonly paletteId: string;
  readonly materialPolicy: string | null;
  readonly overlayPolicy: string | null;
  readonly densityId: string | null;
  readonly density: DensitySpec;
  readonly colors: Readonly<Record<SemanticColorToken, ExportedColor>>;
  readonly chartSeries: readonly ExportedColor[];
  readonly fontFamilies: ThemePalette['fontFamilies'];
  readonly radii: ThemePalette['radii'];
  readonly blur: ThemePalette['blur'];
  readonly overlay: OverlayPolicy | null;
  readonly materials: Readonly<Record<string, unknown>>;
  readonly tokens: Readonly<Record<string, unknown>>;
}

function oklchToSrgb(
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

/** Resolves any `ColorValue` to `[r(0..255), g(0..255), b(0..255), a(0..1)]`, matching `@kgx/host`. */
export function resolveThemeColorToSrgb(
  color: ColorValue,
  ui: UiTheme,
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
      const base = resolveThemeColorToSrgb(ui.color(color.name), ui);
      const nextAlpha = color.alpha !== undefined ? color.alpha : base[3];
      return [base[0], base[1], base[2], Math.max(0, Math.min(1, nextAlpha))];
    }
    case 'mix': {
      const first = resolveThemeColorToSrgb(color.base, ui);
      const second = resolveThemeColorToSrgb(color.target, ui);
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
      return resolveThemeColorToSrgb(ui.color('textPrimary'), ui);
  }
}

function byteHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value)))
    .toString(16)
    .padStart(2, '0');
}

/** Formats an sRGB RGBA tuple as `{ rgba, hex, css }`. */
export function formatExportedColor(
  channels: readonly [number, number, number, number],
): ExportedColor {
  const [r, g, b] = channels;
  const a = Number(Math.max(0, Math.min(1, channels[3])).toFixed(4));
  const opaque = a >= 0.999;
  const hex = opaque
    ? `#${byteHex(r)}${byteHex(g)}${byteHex(b)}`
    : `#${byteHex(r)}${byteHex(g)}${byteHex(b)}${byteHex(a * 255)}`;
  const css = opaque ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
  return { rgba: [r, g, b, opaque ? 1 : a], hex, css };
}

function isColorValue(value: unknown): value is ColorValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const kind = Reflect.get(value, 'kind');
  return (
    kind === 'rgba' ||
    kind === 'oklch' ||
    kind === 'token' ||
    kind === 'mix' ||
    kind === 'transparent' ||
    kind === 'current'
  );
}

/** Recursively replaces `ColorValue` objects in materials and tokens with concrete `ExportedColor`. */
function serializeValue(
  value: unknown,
  ui: UiTheme,
  includeShaderSources: boolean,
  parentKey?: string,
): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (isColorValue(value)) return formatExportedColor(resolveThemeColorToSrgb(value, ui));
  if (Array.isArray(value)) {
    return value.map((item) => serializeValue(item, ui, includeShaderSources));
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    if (!includeShaderSources && parentKey === 'targets' && (key === 'glsl' || key === 'wgsl')) {
      continue;
    }
    const v = Reflect.get(value, key);
    if (v !== undefined) out[key] = serializeValue(v, ui, includeShaderSources, key);
  }
  return out;
}

/**
 * Exports a resolved KGX theme as deterministic JSON-ready data so native and multi-language
 * hosts (Rust, C++, C#, Go, Python) render identical colors, radii, fonts, tokens, and materials.
 */
export function exportThemeData(
  resolved: ResolvedTheme,
  options: ExportThemeOptions = {},
): ExportedThemeData {
  const includeShaderSources = options.includeShaderSources ?? false;
  const { ui, palette } = resolved;
  const colors = {} as Record<SemanticColorToken, ExportedColor>;
  const tokenNames = Object.keys(palette.colors).sort() as SemanticColorToken[];
  for (const name of tokenNames) {
    colors[name] = formatExportedColor(resolveThemeColorToSrgb(palette.colors[name], ui));
  }

  const chartSeries = palette.chartSeries.map((c) =>
    formatExportedColor(resolveThemeColorToSrgb(c, ui)),
  );

  const materials: Record<string, unknown> = {};
  for (const role of [...resolved.materialRoles()].sort()) {
    const ir = resolved.material(role);
    if (ir !== undefined) materials[role] = serializeValue(ir, ui, includeShaderSources);
  }

  const overlay = resolved.overlayPolicy() ?? null;
  const tokens = serializeValue(resolved.tokens, ui, includeShaderSources) as Readonly<
    Record<string, unknown>
  >;

  return {
    schemaVersion: THEME_DATA_SCHEMA_VERSION,
    id: resolved.theme.id,
    name: resolved.theme.name,
    family: resolved.theme.family,
    variant: resolved.variant ?? null,
    appearance: resolved.appearance,
    paletteId: resolved.paletteId,
    materialPolicy: resolved.materialPolicyId ?? null,
    overlayPolicy: resolved.overlayId ?? null,
    densityId: resolved.densityId ?? null,
    density: resolved.density(),
    colors,
    chartSeries,
    fontFamilies: { ...palette.fontFamilies },
    radii: { ...palette.radii },
    blur: { ...palette.blur },
    overlay,
    materials,
    tokens,
  };
}
