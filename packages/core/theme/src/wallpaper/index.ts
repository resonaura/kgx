/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export {
  APPEARANCE_MODES,
  WALLPAPER_BEHAVIORS,
  WALLPAPER_FITS,
  WALLPAPER_SHUFFLE_INTERVALS,
  WALLPAPER_SHUFFLE_SCOPES,
} from './types.js';
export type {
  AppearanceMode,
  ResolvedWallpaper,
  ResolvedWallpaperImage,
  SolarLocation,
  SolarPhase,
  SolarSchedule,
  SolarState,
  WallpaperBehavior,
  WallpaperCategory,
  WallpaperFamily,
  WallpaperFit,
  WallpaperGradientSpec,
  WallpaperImageSpec,
  WallpaperOrigin,
  WallpaperPackManifest,
  WallpaperRgb,
  WallpaperSelection,
  WallpaperShuffleInterval,
  WallpaperShuffleScope,
  WallpaperSolarKeyframe,
  WallpaperTintPair,
  WallpaperVariant,
} from './types.js';
export {
  computeSolarState,
  DEFAULT_SOLAR_SCHEDULE,
  estimateLocationFromTimezone,
  formatSolarMinutes,
  resolveAppearanceMode,
  SOLAR_LOCATION_PRESETS,
  SOLAR_PHASE_LABELS,
  solarKeyframePhase,
} from './solar.js';
export {
  gradientMaterialOf,
  isWallpaperImageSpec,
  resolveWallpaper,
  rgbLuminance,
  rgbToHex,
} from './resolve.js';
export {
  createCustomImageVariant,
  DEFAULT_WALLPAPER_SELECTION,
  familyFromPackManifest,
  shuffleIntervalMs,
  WallpaperManager,
  WallpaperRegistry,
  type WallpaperManagerSnapshot,
} from './manager.js';
export {
  createBuiltinWallpaperFamilies,
  createBuiltinWallpaperRegistry,
  createGlideFamily,
  createPacificFamily,
  getGlobalWallpaperManager,
  getGlobalWallpaperRegistry,
  GLIDE_PACK_MANIFEST,
  PACIFIC_PACK_MANIFEST,
  resolveWebAssetUrl,
  type BuiltinWallpaperOptions,
} from './catalog.js';
