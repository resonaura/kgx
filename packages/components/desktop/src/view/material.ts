/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { BackdropMaterial, colorToken, SolidMaterial, type SurfaceMaterial } from '@kgx/ir';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { useKgxUi } from '@kgx/ui';
import type { WindowMaterial } from '../core/wishes.js';

/** Of the colours behind the parts of windows that let them through. */
const SATURATION = 1.25;

/**
 * How far a vibrancy blurs, in points, however clear the glass of the shell is: it is frosted all
 * the way and bends nothing. Kept at 12pt (24px sigma at 2x Retina) so dual Kawase stays at
 * 4 levels instead of 5, halving blur source margins across overlapping windows.
 */
const VIBRANCY = 12;

/** The material of KGX for the parts of windows that let through what is behind them. */
export function useWindowMaterial(name: WindowMaterial): SurfaceMaterial {
  const { theme, viewport } = useKgxUi();
  const plain = name === 'solid' || viewport.reducedTransparency;
  return React.useMemo(() => {
    if (plain) return new SolidMaterial(colorToken('surfaceSecondary'));
    if (name === 'glass') return createGlassSurfaceMaterial(theme, { variant: 'sidebar' });
    return new BackdropMaterial(
      {
        blurRadius: VIBRANCY,
        saturation: SATURATION,
        vibrancy: 'regular',
        tintColor: theme.color('glassSidebar'),
      },
      { fallbackColor: theme.color('surfaceSecondary') },
    );
  }, [name, plain, theme]);
}
