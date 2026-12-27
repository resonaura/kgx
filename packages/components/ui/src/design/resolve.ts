/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { contrastWindowTheme, tintWindowTheme, type WindowTint } from '../tokens/window.js';
import type {
  PersistentBarGlassConfig,
  Theme,
  ThemeMode,
  ThemePalette,
  ViewportMetrics,
} from '@kgx/ir';
import {
  resolvePreset,
  resolveTheme,
  type KgxTheme,
  type ResolvedComponent,
  type ResolvedTheme,
  type ThemePreset,
  type ThemeSelection,
} from '@kgx/theme';

/** A KGX theme, or a named preset over one (e.g. Aero Dark), given to `KgxUiProvider`'s `design`. */
export type DesignSource = KgxTheme | ThemePreset;

/**
 * App-chosen dimensions. Appearance comes from the provider's `mode`, and accessibility from the
 * viewport (`reducedTransparency`, `reducedMotion`, `highContrast`), so they are not repeated here.
 */
export type DesignSelection = Omit<
  ThemeSelection,
  'appearance' | 'systemAppearance' | 'reducedTransparency' | 'reducedMotion' | 'highContrast'
>;

/** The active KGX theme carried by the UI context. */
export interface DesignState {
  readonly source: DesignSource;
  readonly selection: DesignSelection;
  readonly resolved: ResolvedTheme;
  readonly liquidGlass?: PersistentBarGlassConfig;
  readonly contrast?: number;
}

function isPreset(source: DesignSource): source is ThemePreset {
  return source.kind === 'kgx.theme-preset';
}

/**
 * Resolves `source` for the provider's environment. `appearance` undefined means "the theme's own
 * default" (used when the provider is in `auto` mode and the document states no preference).
 */
export function resolveDesign(
  source: DesignSource,
  selection: DesignSelection,
  appearance: ThemeMode | undefined,
  viewport: ViewportMetrics,
  liquidGlass?: PersistentBarGlassConfig,
  windowTint?: WindowTint,
  contrast?: number,
): DesignState {
  const full: ThemeSelection = {
    ...selection,
    ...(appearance ? { appearance } : {}),
    reducedTransparency: viewport.reducedTransparency,
    reducedMotion: viewport.reducedMotion,
    highContrast: viewport.highContrast,
    ...(liquidGlass ? { liquidGlass } : {}),
  };
  const resolve = (options: ThemeSelection) =>
    isPreset(source) ? resolvePreset(source, options) : resolveTheme(source, options);
  let resolved = resolve(full);
  const clampedContrast =
    contrast !== undefined && Number.isFinite(contrast)
      ? Math.max(0, Math.min(1, contrast))
      : undefined;
  const applyTint = Boolean(windowTint && !viewport.highContrast);
  const applyContrast = clampedContrast !== undefined && clampedContrast > 0.001;
  if (applyTint || applyContrast) {
    let shaped = resolved.definition;
    if (applyTint) shaped = tintWindowTheme(shaped, windowTint);
    if (applyContrast) shaped = contrastWindowTheme(shaped, clampedContrast);
    const {
      radii: _r,
      blur: _b,
      fontFamilies: _f,
      breakpoints: _bp,
      ...palette
    } = shaped.definition;
    const overrides = {
      ...full.overrides,
      palettes: { ...full.overrides?.palettes, [resolved.paletteId]: palette },
    };
    selection = { ...selection, overrides };
    resolved = resolve({ ...full, overrides });
  }
  return {
    source,
    selection,
    resolved,
    ...(liquidGlass ? { liquidGlass } : {}),
    ...(applyContrast ? { contrast: clampedContrast } : {}),
  };
}

/** Applies optional font-family overrides to a Theme definition without duplicating unchanged instances. */
export function withFontFamilies(
  theme: Theme,
  fontFamilies: Partial<ThemePalette['fontFamilies']> | undefined,
): Theme {
  if (!fontFamilies) return theme;
  const cur = theme.definition.fontFamilies;
  if (
    (fontFamilies.sans === undefined || cur?.sans === fontFamilies.sans) &&
    (fontFamilies.mono === undefined || cur?.mono === fontFamilies.mono) &&
    (fontFamilies.display === undefined || cur?.display === fontFamilies.display) &&
    (fontFamilies.emoji === undefined || cur?.emoji === fontFamilies.emoji)
  ) {
    return theme;
  }
  return theme.extend({ fontFamilies });
}

/** Component recipe/slots of the active design, or undefined when the kit draws its Haus skin. */
export function designComponent(
  design: DesignState | undefined,
  name: string,
): ResolvedComponent | undefined {
  return design?.resolved.component(name);
}
