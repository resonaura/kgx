/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  shellGlassControls,
  LIQUID_GLASS_RECIPES,
  LiquidGlassMaterial,
  rgba,
  type ColorValue,
  type SurfaceMaterial,
} from '@kgx/ir';
import { useKgxUi } from '@kgx/ui';

/** How frosted the dock and the switcher are until the person sets it, from 0 to 1. */
export const DOCK_STRENGTH = 0.25;

/** Blur and backing of the glass of the dock. Both grow together, slowly at first. */
export function dockGlass(
  strength: number,
  dark: boolean,
): { readonly blur: number; readonly tint: ColorValue; readonly tintOpacity: number } {
  const recipe = LIQUID_GLASS_RECIPES.dock;
  const { r, g, b } = dark ? recipe.tintDark : recipe.tintLight;
  const { blurRadius, tintOpacity } = shellGlassControls(recipe, strength, dark);
  return {
    blur: blurRadius,
    tint: rgba(Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)),
    tintOpacity,
  };
}

/** The one material of the dock and the switcher; nothing where glass may not let light through. */
export function useDockGlass(strength = DOCK_STRENGTH): SurfaceMaterial | undefined {
  const { theme, viewport } = useKgxUi();
  const dark = theme.mode === 'dark';
  return React.useMemo(() => {
    if (viewport.reducedTransparency) return undefined;
    const recipe = LIQUID_GLASS_RECIPES.dock;
    const { blur, tint, tintOpacity } = dockGlass(strength, dark);
    return new LiquidGlassMaterial({
      perimeter: true,
      blurRadius: blur,
      refractionStrength: recipe.refractionStrength,
      chromaticDispersion: recipe.dispersion,
      saturation: recipe.saturation,
      bevelWidth: recipe.edgeWidth,
      ior: recipe.ior,
      tintColor: tint,
      tintOpacity,
      // <Glass> draws the single visible rim above this refracting layer.
      nativeRim: false,
      edgeHighlight: 0,
      specularDial: 0,
      rimPreset: 'none',
    });
  }, [strength, dark, viewport.reducedTransparency]);
}
