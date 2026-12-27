/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { Desktop, type DesktopProps, type ScreenLayout } from './view/desktop.js';
export { Themed, type ThemedProps } from './view/themed.js';
export { useApps, useShell, useShellState, type AppView } from './view/context.js';
export { useWindowControls } from './view/controls.js';
export { DesktopShell, type ShellState, type View } from './core/shell.js';
export {
  createFileDialogs,
  fileFilterOf,
  type CreateFileDialogsOptions,
  type FileDialogFilter,
  type FileDialogRequest,
  type FileDialogsPort,
  type OpenFileDialogOptions,
  type SaveFileDialogOptions,
} from './core/dialogs.js';
export {
  buildFontStacks,
  DEFAULT_FONT_ROLES,
  YUZU_SCRIPT_FALLBACKS,
  type FontRoles,
} from './core/fonts.js';
export { KEYS, KeyMap, keysOf, readKeys } from './core/keys.js';
export {
  iconLook,
  mergeWishesConfig,
  readWishes,
  splitWishesConfig,
  WISHES,
  type SplitSystemConfig,
  type Wishes,
} from './core/wishes.js';
export {
  globalWallpaperManager,
  isWallpaper,
  resolveDesktopWallpaper,
  syncCustomWallpapers,
  wallpaperFamilies,
  wallpaperHue,
  wallpaperMaterial,
  wallpaperRegistry,
  WALLPAPERS,
  wallpaperTint,
  wallpaperTop,
  wallpaperWash,
  type CustomWallpaperRecord,
  type WallpaperName,
} from './core/wallpapers.js';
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
export {
  readWidgetWishes,
  WIDGET_WISHES,
  WidgetManager,
  type DesktopWidgetInstance,
  type NotificationWidgetInstance,
  type WidgetInstance,
  type WidgetManagerOptions,
  type WidgetRuntimeEntry,
  type WidgetsPort,
  type WidgetsState,
  type WidgetWishes,
} from './widgets/core/index.js';
export { DEFAULT_WIDGET_INSTANCES, registerBuiltinWidgets } from './widgets/builtin/index.js';
