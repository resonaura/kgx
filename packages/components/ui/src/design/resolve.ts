/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import type { PersistentBarGlassConfig, ThemeMode, ViewportMetrics } from '@kazumigx/ir';
import {
  resolvePreset,
  resolveTheme,
  type KgxTheme,
  type ResolvedComponent,
  type ResolvedTheme,
  type ThemePreset,
  type ThemeSelection,
} from '@kazumigx/theme';

/** A KGX theme, or a named preset over one (e.g. Aero Dark), given to `HausUiProvider`'s `design`. */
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
): DesignState {
  const full: ThemeSelection = {
    ...selection,
    ...(appearance ? { appearance } : {}),
    reducedTransparency: viewport.reducedTransparency,
    reducedMotion: viewport.reducedMotion,
    highContrast: viewport.highContrast,
    ...(liquidGlass ? { liquidGlass } : {}),
  };
  const resolved = isPreset(source) ? resolvePreset(source, full) : resolveTheme(source, full);
  return { source, selection, resolved, ...(liquidGlass ? { liquidGlass } : {}) };
}

/** Component recipe/slots of the active design, or undefined when the kit draws its Haus skin. */
export function designComponent(
  design: DesignState | undefined,
  name: string,
): ResolvedComponent | undefined {
  return design?.resolved.component(name);
}
