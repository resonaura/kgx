/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets } from '@kgx/ir';
import type { Space } from '@kgx/spaces';
import { Box } from '@kgx/ui';
import { isWallpaper, wallpaperMaterial, type WallpaperName } from '../core/wallpapers.js';
import { useShellSelector } from './context.js';

/** The wallpaper of a desktop: its own, or that of all. */
export function useWallpaper(space: Space | undefined): WallpaperName {
  const fallback = useShellSelector((state) => state.wishes.wallpaper);
  return isWallpaper(space?.wallpaper) ? space.wallpaper : fallback;
}

export const Wallpaper = React.memo(function Wallpaper({
  space,
}: {
  readonly space: Space | undefined;
}): React.ReactElement {
  const dark = useShellSelector((state) => state.wishes.dark);
  const name = useWallpaper(space);
  const material = React.useMemo(() => wallpaperMaterial(name, dark), [name, dark]);
  return (
    <Box
      ariaHidden
      dataKind="wallpaper"
      style={{
        layout: { position: 'absolute', inset: insets(0) },
        material,
        pointerEvents: 'none',
      }}
    />
  );
});
