/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { HausAudio, hausMember } from './audio/haus.js';
export * from './audio/latency.js';
export { AudioSyncEngine, speakerPosition, type SpatialRoomScene } from './audio/sync.js';
export { CalibrationSession, type SyncCalibrationAdapter } from './audio/calibration.js';
export { midiBus } from './audio/midi.js';
export * from './cast/discovery.js';
export * from './cast/session.js';
export * from './cast/transport.js';
export * from './clipboard/index.js';
export { Desktop, type DesktopProps } from './view/desktop.js';
export {
  around,
  makeMain,
  moveDisplay,
  type Display,
  type DisplayChange,
  type DisplayMode,
  type DisplaysState,
  type DisplayTurn,
} from './displays/arrange.js';
export type { ScreenLayout } from './system/edge.js';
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
  createSystemDialogs,
  type ActiveSystemPrompt,
  type SystemDialogsPort,
  type SystemPromptAction,
  type SystemPromptField,
  type SystemPromptOptions,
  type SystemPromptResult,
} from './core/system-dialogs.js';
export {
  createSystemMenus,
  type ActiveSystemMenu,
  type PresentSystemMenuOptions,
  type SystemMenusPort,
} from './system/menus.js';
export {
  buildFontStacks,
  DEFAULT_FONT_ROLES,
  YUZU_SCRIPT_FALLBACKS,
  type FontRoles,
} from './core/fonts.js';
export { KEYS, KeyMap, keysOf, readKeys } from './core/keys.js';
export {
  MOUSE,
  POINTER_ACCELERATIONS,
  POINTER_BUTTONS,
  pointerInputConfig,
  readMouseWishes,
  readTrackpadWishes,
  TRACKPAD,
  TRACKPAD_SCROLL_METHODS,
  TRACKPAD_SECONDARY_CLICKS,
  type MouseWishes,
  type PointerAcceleration,
  type PointerButton,
  type TrackpadScrollMethod,
  type TrackpadSecondaryClick,
  type TrackpadWishes,
} from './system/pointer.js';
export {
  iconLook,
  mergeWishesConfig,
  readWishes,
  splitWishesConfig,
  WHISPER,
  WHISPER_MODELS,
  WHISPER_PRIORITIES,
  WISHES,
  type SplitSystemConfig,
  type WhisperModelId,
  type WhisperPriority,
  type WhisperWishes,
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
export * from './core/storage.js';
export * from './core/icc/port.js';
export * from './core/optics/open.js';
export type * from './core/optics/port.js';
export type { Draw, Face } from './core/reading/faces.js';
export type * from './core/reading/port.js';
export { createTextReader } from './core/reading/read.js';
export type * from './core/screen/port.js';
export { cutPicture } from './core/screen/scale.js';
export * from './core/speech/port.js';
export * from './core/speech/neural/index.js';
export { Profile } from './core/icc/profile.js';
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
export { LockScreenController, type LockSnapshot, type LockState } from './lock/controller.js';
export type * from './lock/ports.js';
export { LOCK, readLock, idlePhase, type LockPreferences } from './lock/preferences.js';
export {
  SystemTimeLocaleProvider,
  systemTimeLocaleStore,
  useSystemTimeLocale,
  formatSystemTime,
  formatSystemDate,
  formatSystemNumber,
  formatTemperature,
  formatMeasurement,
  offsetMs,
} from './locale/system.js';
export { TIME_LOCALE, readTimeLocale, updateTimeLocale, type TimeLocale } from './locale/state.js';
export { emojiArt, keepEmojiArtIn, SUGGESTED as SUGGESTED_EMOJI } from './lock/emoji.js';
export { UserAvatar } from './lock/avatar.js';
export { LockSurfaceView } from './lock/screen.js';
export * from './system/apple.js';
export { isNativeYuzuRuntime } from './system/runtime.js';
export * from './continuity/index.js';
export * from './privacy/types.js';
export * from './privacy/media-types.js';
export type * from './privacy/ports.js';
export {
  createBrowserPrivacyPort,
  createMockTccProvider,
  type BrowserPrivacyOptions,
} from './privacy/browser/tcc.js';
export { STORE_APP_NAME } from './locale/programs/apps/app-store.js';
export type { SoftwareUpdatePort } from './programs/app-store/types.js';
export {
  createBrowserMediaPrivacyMonitor,
  type BrowserMediaMonitorHandle,
  type BrowserMediaMonitorOptions,
} from './privacy/browser/monitor.js';
export {
  createBrowserAudioFxPort,
  type BrowserAudioFxHandle,
  type BrowserAudioFxOptions,
} from './privacy/browser/audiofx.js';
export {
  createBrowserCameraFxPort,
  type BrowserCameraFxHandle,
  type BrowserCameraFxOptions,
} from './privacy/browser/camfx.js';
export { createBrowserPrivacyStack, type BrowserPrivacyStack } from './privacy/browser/stack.js';
export {
  createSharedOnnxMediaEngine,
  MEDIA_FX_MODEL_DIGESTS,
  type SharedOnnxMediaEngine,
} from './privacy/browser/onnx-runtime.js';
export * from './privacy/camfx-math.js';
export {
  DesktopPrivacyOverlays,
  EdgeLightOverlay,
  PresenterBubbleOverlay,
} from './privacy/overlays.js';
export { registerPrivacyPopoverRenderers } from './privacy/indicators.js';
export { PermissionPromptOverlay, QuitAndReopenSheet } from './privacy/prompt.js';
export { SensitiveAuthSheet } from './privacy/auth-gate.js';
export * from './shortcuts/index.js';
export * from './capture/index.js';
export * from './controls/index.js';
export {
  detectUserInputSources,
  isSolidInputBadge,
  LAYOUTS,
  MENU,
  type Layout,
  type MenuPreferences,
} from './settings/preferences.js';
export type { WifiAddress, WifiDetails, WifiJoin, WifiMore } from './wireless/wifi.js';
export * from './voiceover/index.js';
export { ShellGuard } from './system/panic/index.js';

export {
  isOver,
  isVisible,
  NEARBY,
  NEARBY_WAYS,
  NEARBY_WHILE_MS,
  readNearby,
  type NearbyFile,
  type NearbyKind,
  type NearbyPeer,
  type NearbyPort,
  type NearbyState,
  type NearbyStep,
  type NearbyTransfer,
  type NearbyVisible,
  type NearbyWay,
  type NearbyWishes,
} from './nearby/port.js';
