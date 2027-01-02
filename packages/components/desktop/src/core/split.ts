/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Wishes } from './wishes.js';

export const WHISPER_MODELS = ['tiny', 'base', 'small'] as const;
export type WhisperModelId = (typeof WHISPER_MODELS)[number];
export const WHISPER_PRIORITIES = ['eco', 'balanced', 'fast'] as const;
export type WhisperPriority = (typeof WHISPER_PRIORITIES)[number];

/** Background speech-to-text (Whisper) settings shared across Voice Memos and System Settings. */
export interface WhisperWishes {
  readonly enabled: boolean;
  readonly model: WhisperModelId;
  readonly language: string;
  readonly priority: WhisperPriority;
  readonly pauseOnBattery: boolean;
}

export const WHISPER: WhisperWishes = {
  enabled: true,
  model: 'base',
  language: 'auto',
  priority: 'eco',
  pauseOnBattery: true,
};

export function readWhisperWishes(raw: unknown, or: WhisperWishes): WhisperWishes {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return or;
  const r = raw as Readonly<Record<string, unknown>>;
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : or.enabled,
    model: WHISPER_MODELS.find((m) => m === r.model) ?? or.model,
    language: typeof r.language === 'string' && r.language.trim() ? r.language.trim() : or.language,
    priority: WHISPER_PRIORITIES.find((p) => p === r.priority) ?? or.priority,
    pauseOnBattery: typeof r.pauseOnBattery === 'boolean' ? r.pauseOnBattery : or.pauseOnBattery,
  };
}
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
      mouse: wishes.mouse,
      trackpad: wishes.trackpad,
      quiet: wishes.quiet,
      apple: wishes.apple,
      search: wishes.search,
      timeLocale: wishes.timeLocale,
      menu: wishes.menu,
      options: wishes.options,
      lock: wishes.lock,
      widgets: wishes.widgets,
      whisper: wishes.whisper,
    },
  };
}
