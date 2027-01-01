/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  BackdropMaterial,
  colorToken,
  GradientMaterial,
  mixColor,
  rgba,
  SolidMaterial,
  type SurfaceMaterial,
} from '@kgx/ir';
import { spaceById } from '@kgx/spaces';
import { createGlassSurfaceMaterial } from '@kgx/theme-mizu';
import { useKgxUi, useResolvedWallpaper } from '@kgx/ui';
import type { WindowMaterial } from '../core/wishes.js';
import { useShellSelector } from './context.js';
import { useWallpaper } from './wallpaper.js';

/** Of the colours behind the parts of windows that let them through. */
const SATURATION = 1.35;

/**
 * How far vibrancy blurs, in points, paired with subtle monochrome frosted film grain so
 * sidebars, sheets, and floating surfaces read like dense tactile frosted glass.
 */
const VIBRANCY = 28;
const VIBRANCY_NOISE = 0.024;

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
        noiseOpacity: VIBRANCY_NOISE,
      },
      { fallbackColor: theme.color('surfaceSecondary') },
    );
  }, [name, plain, theme]);
}

/** A background window takes its light from its desktop without reading other windows. */
export function useFrameMaterial(
  name: WindowMaterial,
  focused: boolean,
  spaceId: string,
): SurfaceMaterial {
  const live = useWindowMaterial(name);
  const space = useShellSelector(
    (state) => spaceById(state.desktop, spaceId),
    (a, b) => a?.wallpaper === b?.wallpaper,
  );
  const wallpaper = useResolvedWallpaper(useWallpaper(space));
  const tint = useShellSelector((state) => state.wishes.tintWindows);
  const dark = useKgxUi().theme.mode === 'dark';
  return React.useMemo(() => {
    if (focused || name !== 'vibrancy' || live.kind !== 'backdrop') return live;
    const paper = wallpaper.backdropMaterial;
    const wash = rgba(...wallpaper.tint);
    const stops = paper.kind === 'gradient' ? paper.stops : [];
    const top = colorToken('surfaceElevated', 1);
    const base = colorToken('glassSidebar', 1);
    const light = stops[0]?.color ?? wash;
    const shade = stops.at(-1)?.color ?? wash;
    return new GradientMaterial(
      [
        { offset: 0, color: tint ? mixColor(top, light, dark ? 0.08 : 0.13) : top },
        {
          offset: 1,
          color: tint ? mixColor(base, mixColor(shade, wash, 0.4), dark ? 0.12 : 0.19) : base,
        },
      ],
      155,
    );
  }, [focused, name, live, wallpaper, tint, dark]);
}
