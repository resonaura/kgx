/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets } from '@kgx/ir';
import type { Space } from '@kgx/spaces';
import { Box } from '@kgx/ui';
import { isWallpaper, wallpaperMaterial, type WallpaperName } from '../core/wallpapers.js';
import { useShellState } from './context.js';

/** The wallpaper of a desktop: its own, or that of all. */
export function useWallpaper(space: Space | undefined): WallpaperName {
  const { wishes } = useShellState();
  return isWallpaper(space?.wallpaper) ? space.wallpaper : wishes.wallpaper;
}

export function Wallpaper({ space }: { readonly space: Space | undefined }): React.ReactElement {
  const { dark } = useShellState().wishes;
  const name = useWallpaper(space);
  return (
    <Box
      ariaHidden
      dataKind="wallpaper"
      style={{
        layout: { position: 'absolute', inset: insets(0) },
        material: wallpaperMaterial(name, dark),
        pointerEvents: 'none',
      }}
    />
  );
}
