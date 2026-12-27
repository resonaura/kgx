/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { Space } from '@kgx/spaces';
import { useResolvedWallpaper, WallpaperSurface } from '@kgx/ui';
import { isWallpaper, type WallpaperName } from '../core/wallpapers.js';
import { useShellSelector } from './context.js';

/** The wallpaper of a desktop: global when `wallpaperAllSpaces` is on, otherwise per-Space override. */
export function useWallpaper(space: Space | undefined): WallpaperName {
  const { fallback, allSpaces } = useShellSelector(
    (state) => ({
      fallback: state.wishes.wallpaper,
      allSpaces: state.wishes.wallpaperAllSpaces,
    }),
    (a, b) => a.fallback === b.fallback && a.allSpaces === b.allSpaces,
  );
  if (allSpaces) return fallback;
  return isWallpaper(space?.wallpaper) ? space.wallpaper : fallback;
}

export const Wallpaper = React.memo(function Wallpaper({
  space,
  thumbnail = false,
}: {
  readonly space: Space | undefined;
  readonly thumbnail?: boolean;
}): React.ReactElement {
  const name = useWallpaper(space);
  const resolved = useResolvedWallpaper(name);
  return <WallpaperSurface wallpaper={resolved} thumbnail={thumbnail} />;
});
