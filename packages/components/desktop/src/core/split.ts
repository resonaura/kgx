/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Wishes } from './wishes.js';
/**
 * Splits `Wishes` into declarative domain config files matching Linux `~/.config/yuzuos/`:
 * - `appearance.json` (theme, solar sunrise/sunset, accent, glass, icons)
 * - `wallpaper.json` (active wallpaper, dynamic/auto/still mode, fit, shuffle, custom library)
 * - `desktop.json` (dock, launchpad, keyboard, notifications, search)
 */
export interface SplitSystemConfig {
  readonly appearance: Record<string, unknown>;
  readonly wallpaper: Record<string, unknown>;
  readonly desktop: Record<string, unknown>;
}

export function splitWishesConfig(wishes: Wishes): SplitSystemConfig {
  return {
    appearance: {
      schemaVersion: 1,
      dark: wishes.dark,
      autoAppearance: wishes.autoAppearance,
      solar: wishes.solar,
      accent: wishes.accent,
      onAccent: wishes.onAccent,
      tintColors: wishes.tintColors,
      caret: wishes.caret,
      icons: wishes.icons,
      tint: wishes.tint,
      shade: wishes.shade,
      material: wishes.material,
      bar: wishes.bar,
      windowDecorations: wishes.windowDecorations,
      strength: wishes.strength,
      contrast: wishes.contrast,
      tintWindows: wishes.tintWindows,
      fonts: wishes.fonts,
    },
    wallpaper: {
      schemaVersion: 1,
      wallpaper: wishes.wallpaper,
      wallpaperBehavior: wishes.wallpaperBehavior,
      wallpaperFit: wishes.wallpaperFit,
      wallpaperAllSpaces: wishes.wallpaperAllSpaces,
      wallpaperShuffle: wishes.wallpaperShuffle,
      wallpaperShuffleScope: wishes.wallpaperShuffleScope,
      wallpaperFolders: wishes.wallpaperFolders,
      customWallpapers: wishes.customWallpapers,
    },
    desktop: {
      schemaVersion: 1,
      dock: wishes.dock,
      desk: wishes.desk,
      sight: wishes.sight,
      launchpad: wishes.launchpad,
      keyboard: wishes.keyboard,
      fnKeyAction: wishes.fnKeyAction,
      keys: wishes.keys,
      quiet: wishes.quiet,
      apple: wishes.apple,
      search: wishes.search,
      timeLocale: wishes.timeLocale,
      menu: wishes.menu,
      options: wishes.options,
      lock: wishes.lock,
      widgets: wishes.widgets,
    },
  };
}
