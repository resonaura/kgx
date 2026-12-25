/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  glassMaterialControls,
  LIQUID_GLASS_RECIPES,
  LiquidGlassMaterial,
  rgba,
  type ColorValue,
  type SurfaceMaterial,
} from '@kgx/ir';
import { useKgxUi } from '@kgx/ui';

/** How frosted the dock and the switcher are until the person sets it, from 0 to 1. */
export const DOCK_STRENGTH = 0.25;

/** More than this hides what is behind; it is what the middle of the recipe came to. */
const FROSTED = 16;

/** What backs the clearest glass: just enough for the icons to stand on something. */
const CLEAREST = 0.06;

/** Blur and backing of the glass of the dock. Both grow together, slowly at first. */
export function dockGlass(
  strength: number,
  dark: boolean,
): { readonly blur: number; readonly tint: ColorValue; readonly tintOpacity: number } {
  const recipe = LIQUID_GLASS_RECIPES.dock;
  const { r, g, b, a } = dark ? recipe.tintDark : recipe.tintLight;
  const most = recipe.maxTintOpacity ?? a;
  const { amount, blurRadius } = glassMaterialControls(
    { ...recipe, maxBlurRadius: FROSTED },
    strength,
  );
  return {
    blur: blurRadius,
    tint: rgba(Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)),
    tintOpacity: CLEAREST + (most - CLEAREST) * amount ** 1.3,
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
      blurRadius: blur,
      refractionStrength: recipe.refractionStrength,
      chromaticDispersion: recipe.dispersion,
      saturation: recipe.saturation,
      bevelWidth: recipe.edgeWidth,
      ior: recipe.ior,
      tintColor: tint,
      tintOpacity,
      rimPreset: 'none',
    });
  }, [strength, dark, viewport.reducedTransparency]);
}
