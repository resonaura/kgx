/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  getGlobalWallpaperManager,
  type ResolvedWallpaper,
  type WallpaperManager,
  type WallpaperManagerSnapshot,
} from '@kgx/theme';

const WallpaperContext = React.createContext<WallpaperManager | null>(null);

export interface KgxWallpaperProviderProps {
  /** Custom wallpaper manager instance; omit to inherit or use the global singleton manager. */
  readonly manager?: WallpaperManager;
  readonly children?: React.ReactNode;
}

/** Provides a global reactive `WallpaperManager` to all descendants, parallel to themes and styles. */
export function KgxWallpaperProvider({
  manager,
  children,
}: KgxWallpaperProviderProps): React.ReactElement {
  const inherited = React.useContext(WallpaperContext);
  const active = manager ?? inherited ?? getGlobalWallpaperManager();
  return <WallpaperContext.Provider value={active}>{children}</WallpaperContext.Provider>;
}

/** Returns the active global `WallpaperManager` in context (falling back to the process singleton). */
export function useKgxWallpaperManager(): WallpaperManager {
  return React.useContext(WallpaperContext) ?? getGlobalWallpaperManager();
}

/** Subscribes reactively to the global wallpaper and solar-appearance snapshot. */
export function useKgxWallpaper(): WallpaperManagerSnapshot {
  const manager = useKgxWallpaperManager();
  return React.useSyncExternalStore(manager.subscribe, manager.snapshot, manager.snapshot);
}

/** Resolves either a specific wallpaper ID (e.g. a Space override) or the global active wallpaper. */
export function useResolvedWallpaper(overrideId?: string): ResolvedWallpaper {
  const manager = useKgxWallpaperManager();
  const snapshot = useKgxWallpaper();
  return React.useMemo(() => {
    if (!overrideId || overrideId === snapshot.selection.id) return snapshot.active;
    return manager.resolve(overrideId, snapshot.solar, snapshot.resolvedAppearance === 'dark');
  }, [manager, overrideId, snapshot]);
}
