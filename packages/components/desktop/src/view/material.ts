/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  glassMaterialControls,
  LIQUID_GLASS_RECIPES,
  BackdropMaterial,
  colorToken,
  SolidMaterial,
  type SurfaceMaterial,
} from '@kgx/ir';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { useKgxUi } from '@kgx/ui';
import type { WindowMaterial } from '../core/wishes.js';

/** Of the colours behind the parts of windows that let them through. */
const SATURATION = 1.25;

/** The material of KGX for the parts of windows that let through what is behind them. */
export function useWindowMaterial(name: WindowMaterial): SurfaceMaterial {
  const { theme, viewport } = useKgxUi();
  const plain = name === 'solid' || viewport.reducedTransparency;
  return React.useMemo(() => {
    if (plain) return new SolidMaterial(colorToken('surfaceSecondary'));
    if (name === 'glass')
      return createGlassSurfaceMaterial(theme, { variant: 'sidebar', saturation: SATURATION });
    const { glass, strength } = theme.palette.blur;
    const { blurRadius } = glassMaterialControls(
      { ...LIQUID_GLASS_RECIPES.dock, maxBlurRadius: glass },
      strength ?? 1,
    );
    return new BackdropMaterial(
      {
        blurRadius,
        saturation: SATURATION,
        vibrancy: 'regular',
        tintColor: theme.color('glassSidebar'),
      },
      { fallbackColor: theme.color('surfaceSecondary') },
    );
  }, [name, plain, theme]);
}
