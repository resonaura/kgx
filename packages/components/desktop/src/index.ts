/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { Desktop, type DesktopProps, type ScreenLayout } from './view/desktop.js';
export { Themed, type ThemedProps } from './view/themed.js';
export { useApps, useShell, useShellState, type AppView } from './view/context.js';
export { useWindowControls } from './view/controls.js';
export { DesktopShell, type ShellState, type View } from './core/shell.js';
export { KEYS, KeyMap, keysOf, readKeys } from './core/keys.js';
export { iconLook, readWishes, WISHES, type Wishes } from './core/wishes.js';
export { isWallpaper, wallpaperHue, WALLPAPERS, type WallpaperName } from './core/wallpapers.js';
export type * from './core/ports.js';
export type * from './core/search.js';
export { StrangeServerError } from './core/ports.js';
export { openTimers, type Timer, type Timers } from './core/timers.js';
export { createValue, type Value } from './core/value.js';
export {
  readSettings,
  SETTINGS,
  settingsOf,
  type SettingsChange,
  type SettingsPort,
  type SettingsState,
} from './core/settings.js';
