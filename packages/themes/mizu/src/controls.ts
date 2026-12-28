/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import { colorToken, rgba, type ColorValue, type ShadowSpec } from '@kgx/ir';
import { resolvePersistentBarGlass, type PersistentBarGlassConfig } from '@kgx/ir';
import {
  BackdropMaterial,
  glassMaterialControls,
  shellGlassControls,
  LIQUID_GLASS_RECIPES,
  LiquidGlassMaterial,
  SolidMaterial,
  type RimLightingPreset,
  type SurfaceMaterial,
} from '@kgx/ir';
import type { UiTheme } from '@kgx/ir';

export type ControlSize = 'sm' | 'md' | 'lg';

/** Optical control surface shared by Buttons and camera chrome; tint is opt-in. */
export function createControlGlassMaterial(
  theme: UiTheme,
  settings?: PersistentBarGlassConfig,
  reducedTransparency = false,
  tintOpacity = 0,
  tintColor?: ColorValue,
): SurfaceMaterial {
  if (reducedTransparency) return new SolidMaterial(theme.color('card'));
  const resolved = resolvePersistentBarGlass(settings, theme.mode === 'dark');
  const effectiveTintColor = tintColor ?? theme.color('canvas');
  if (settings?.enabled === false) {
    return new BackdropMaterial({
      blurRadius: resolved.blurRadius,
      saturation: resolved.saturation,
      tintColor: effectiveTintColor,
      tintOpacity,
    });
  }
  return new LiquidGlassMaterial({
    ...resolved,
    tintColor: effectiveTintColor,
    tintOpacity,
    nativeRim: true,
    rimPreset: 'none',
    cornerExponent: 1,
  });
}

export const CONTROL_SIZES: Readonly<
  Record<ControlSize, { readonly height: number; readonly padX: number; readonly fontSize: number }>
> = {
  sm: { height: 28, padX: 12, fontSize: 13 },
  md: { height: 32, padX: 14, fontSize: 13 },
  lg: { height: 40, padX: 16, fontSize: 14 },
};

export interface SwitchSizeMetrics {
  readonly scale: number;
  readonly width: number;
  readonly height: number;
  readonly thumbWidth: number;
  readonly thumbHeight: number;
  readonly thumbBoxWidth: number;
  readonly thumbBoxHeight: number;
  readonly thumbLeft: number;
  readonly pad: number;
  readonly travel: number;
}

function buildSwitchSize(height: number): SwitchSizeMetrics {
  const scale = height / 67;
  const width = Math.round(160 * scale);
  const thumbBoxWidth = Number((146 * scale).toFixed(2));
  const thumbBoxHeight = Number((92 * scale).toFixed(2));
  return {
    scale,
    width,
    height,
    thumbWidth: Math.round(thumbBoxWidth * 0.65),
    thumbHeight: Math.round(thumbBoxHeight * 0.65),
    thumbBoxWidth,
    thumbBoxHeight,
    thumbLeft: Number((-21.95 * scale).toFixed(2)),
    pad: 2,
    travel: Number((57.9 * scale).toFixed(2)),
  };
}

/** Visual geometry shared by TSX controls and scene blueprints. */
export const SWITCH_SIZES: Readonly<Record<ControlSize, SwitchSizeMetrics>> = {
  // SwiftUI grouped form, in points. The motion layer rests at 65% of the lens.
  sm: {
    scale: 16 / 67,
    width: 36,
    height: 16,
    thumbWidth: 21,
    thumbHeight: 13,
    thumbBoxWidth: 21 / 0.65,
    thumbBoxHeight: 13 / 0.65,
    thumbLeft: 12 - 21 / 1.3,
    pad: 1.5,
    travel: 12,
  },
  md: buildSwitchSize(22),
  lg: buildSwitchSize(26),
};

export interface SliderSizeMetrics {
  readonly height: number;
  readonly trackHeight: number;
  readonly magnifiedTrackHeight: number;
  readonly thumbWidth: number;
  readonly thumbHeight: number;
  readonly thumbBoxWidth: number;
  readonly thumbBoxHeight: number;
  readonly pad: number;
  readonly minFill: number;
}

export const SLIDER_SIZES: Readonly<Record<ControlSize, SliderSizeMetrics>> = {
  sm: {
    height: 16,
    trackHeight: 6,
    magnifiedTrackHeight: 6,
    thumbWidth: 20,
    thumbHeight: 16,
    thumbBoxWidth: 20 / 0.6,
    thumbBoxHeight: 16 / 0.6,
    pad: 0,
    minFill: 10,
  },
  md: {
    height: 34,
    trackHeight: 5,
    magnifiedTrackHeight: 7,
    thumbWidth: 30,
    thumbHeight: 20,
    thumbBoxWidth: 50,
    thumbBoxHeight: 34,
    pad: 0,
    minFill: 15,
  },
  lg: {
    height: 40,
    trackHeight: 6,
    magnifiedTrackHeight: 8,
    thumbWidth: 36,
    thumbHeight: 24,
    thumbBoxWidth: 60,
    thumbBoxHeight: 40,
    pad: 0,
    minFill: 18,
  },
};

export const THUMB_SHADOWS: readonly ShadowSpec[] = [
  { offsetX: 0, offsetY: 2, blurRadius: 8, color: rgba(0, 0, 0, 0.18) },
];

// Moved to the IR so renderers can parse colors without depending on a theme.
export { parseColorInput } from '@kgx/ir';

/** Blur and backing at a strength, up to those of the recipe. They grow by one curve. */
function frosted(strength: number, fullBlur: number, fullTint: number) {
  const { amount, blurRadius } = glassMaterialControls(
    { ...LIQUID_GLASS_RECIPES.dock, maxBlurRadius: fullBlur },
    strength,
  );
  const least = fullTint / 1.8;
  return { blurRadius, tintOpacity: least + (fullTint - least) * amount ** 1.3 };
}

/**
 * Builds Haus's `LiquidGlassMaterial` (`haus.liquid-glass.v1` WGSL/GLSL/SVG)
 * parameterized from the unified `UiTheme` tokens.
 */
export function createGlassSurfaceMaterial(
  theme: UiTheme,
  options: {
    readonly variant?: 'regular' | 'clear' | 'field' | 'sidebar' | 'menu' | 'within';
    readonly active?: boolean;
    readonly tint?: ColorValue;
    readonly rimPreset?: RimLightingPreset | 'none';
    readonly blurRadius?: number;
    readonly refractionStrength?: number;
    readonly chromaticDispersion?: number;
    readonly saturation?: number;
    readonly reducedTransparency?: boolean;
  } = {},
): SurfaceMaterial {
  const variant = options.variant ?? 'regular';
  // Popup backgrounds use the same flat vibrancy as a window sidebar.
  if (variant === 'menu') {
    const fallbackColor = theme.color('surfaceSecondary');
    if (options.reducedTransparency) return new SolidMaterial(fallbackColor);
    return new BackdropMaterial(
      {
        blurRadius: options.blurRadius ?? 40,
        saturation: 1.25,
        vibrancy: 'regular',
        tintColor: options.tint ?? theme.color('glassSidebar'),
      },
      { fallbackColor },
    );
  }
  const baseTint =
    options.tint ??
    (variant === 'clear'
      ? theme.color(options.active ? 'glassClearActive' : 'glassClear')
      : variant === 'field'
        ? theme.color(options.active ? 'glassFieldActive' : 'glassField')
        : variant === 'sidebar'
          ? theme.color('glassSidebar')
          : variant === 'within'
            ? theme.color(options.active ? 'glassWithinActive' : 'glassWithin')
            : theme.color(options.active ? 'glassRegularActive' : 'glassRegular'));

  if (options.reducedTransparency || variant === 'within') {
    return new SolidMaterial(variant === 'clear' ? theme.color('surfaceElevated') : baseTint);
  }

  if (variant === 'sidebar' || variant === 'regular') {
    const recipe = variant === 'sidebar' ? LIQUID_GLASS_RECIPES.sidebar : LIQUID_GLASS_RECIPES.hud;
    const panel = shellGlassControls(recipe, theme.palette.blur.strength, theme.mode === 'dark');
    return new LiquidGlassMaterial({
      perimeter: true,
      blurRadius: options.blurRadius ?? panel.blurRadius,
      tintColor: baseTint,
      tintOpacity: options.tint === undefined ? panel.tintOpacity : 0.86,
      refractionStrength: options.refractionStrength ?? recipe.refractionStrength,
      chromaticDispersion: options.chromaticDispersion ?? recipe.dispersion,
      bevelWidth: recipe.edgeWidth,
      ior: recipe.ior,
      saturation: options.saturation ?? recipe.saturation,
      rimPreset: options.rimPreset ?? 'none',
      cornerExponent: 1.4,
    });
  }
  const strength = options.blurRadius === undefined ? theme.palette.blur.strength : undefined;
  const fullBlur = options.blurRadius ?? (variant === 'clear' ? 2 : 14);
  const saturation =
    options.saturation ?? (variant === 'field' ? (theme.mode === 'dark' ? 1.7 : 1.95) : 1.5);
  const fullTint =
    options.tint !== undefined
      ? variant === 'clear'
        ? 0.7
        : 0.86
      : baseTint.kind === 'rgba' || baseTint.kind === 'oklch'
        ? baseTint.a
        : 0.42;
  const { blurRadius, tintOpacity } =
    strength === undefined || variant === 'clear'
      ? { blurRadius: fullBlur, tintOpacity: fullTint }
      : frosted(strength, fullBlur, fullTint);

  return new LiquidGlassMaterial({
    blurRadius,
    refractionStrength: options.refractionStrength ?? (variant === 'clear' ? 20 : 14),
    chromaticDispersion: options.chromaticDispersion ?? (variant === 'clear' ? 0.85 : 0.55),
    saturation,
    tintColor: baseTint,
    tintOpacity,
    rimPreset: options.rimPreset ?? 'none',
    cornerExponent: 1.4,
  });
}

/**
 * Builds Haus's static, cacheable `LiquidGlassMaterial` (`haus.liquid-glass.v1`)
 * for lifted interactive lenses (Switch, Slider, SegmentedControl, TabBar, CategoryDock).
 * Shader uniforms remain constant across frames while the compositor animates transform & opacity.
 */
export function createLensMaterial(
  theme: UiTheme,
  options: {
    readonly refractionStrength?: number;
    readonly chromaticDispersion?: number;
    readonly magnification?: number;
    readonly bevelWidth?: number;
    readonly saturation?: number;
    readonly blurRadius?: number;
    readonly tint?: ColorValue;
    readonly tintOpacity?: number;
    readonly rimPreset?: RimLightingPreset | 'none';
  } = {},
): LiquidGlassMaterial {
  return new LiquidGlassMaterial({
    blurRadius: options.blurRadius ?? 0,
    refractionStrength: options.refractionStrength ?? 24,
    chromaticDispersion: options.chromaticDispersion ?? 1.0,
    magnification: options.magnification ?? 1,
    ...(options.bevelWidth !== undefined ? { bevelWidth: options.bevelWidth } : {}),
    saturation: options.saturation ?? 1.35,
    tintColor: options.tint ?? theme.color('glassLens'),
    tintOpacity: options.tintOpacity ?? (theme.mode === 'dark' ? 0.03 : 0.02),
    rimPreset: options.rimPreset ?? 'none',
    cornerExponent: 1.4,
  });
}

/**
 * Builds the theme- and blur-aware frosted `BackdropMaterial` shared by persistent chrome
 * such as `DesktopTopbar` and blurred `SegmentedControl` tracks.
 */
export function createPersistentBarBackdropMaterial(
  theme: UiTheme,
  liquidGlass?: PersistentBarGlassConfig,
): BackdropMaterial {
  const resolved = liquidGlass
    ? resolvePersistentBarGlass(liquidGlass, theme.mode === 'dark')
    : undefined;
  const blurRadius =
    resolved && (liquidGlass?.enabled || liquidGlass?.blurPx !== undefined)
      ? resolved.blurRadius
      : 24;
  const saturation = resolved?.saturation ?? 1.25;
  const hasExplicitGlassSetting = Boolean(
    resolved && (liquidGlass?.enabled || liquidGlass?.blurPx !== undefined),
  );
  const tintOpacity = hasExplicitGlassSetting
    ? resolved?.blurRadius === 0
      ? 0.78
      : resolved?.tintOpacity
    : (resolved?.tintOpacity ?? (theme.mode === 'dark' ? 0.56 : 0.5));
  return new BackdropMaterial(
    {
      blurRadius,
      saturation,
      tintColor: colorToken('canvas'),
      tintOpacity,
    },
    { fallbackColor: colorToken('card') },
  );
}
