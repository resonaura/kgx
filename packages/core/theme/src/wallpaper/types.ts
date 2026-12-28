/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { GradientMaterial, SolidMaterial } from '@kgx/ir';

/** sRGB triplet, 0..255 per channel. */
export type WallpaperRgb = readonly [red: number, green: number, blue: number];

/** High-level grouping matching macOS System Settings -> Wallpaper sections. */
export type WallpaperCategory =
  'collections' | 'dynamic' | 'gradients' | 'pictures' | 'colors' | 'custom';

/**
 * How a wallpaper responds to system appearance and solar time of day:
 * - `dynamic`: shifts continuously with solar elevation (dawn -> day -> golden hour -> night).
 * - `automatic`: tracks system Appearance (Light in light mode, Dark in dark mode).
 * - `light`: always locked to the Light (Still) variant.
 * - `dark`: always locked to the Dark (Still) variant.
 */
export const WALLPAPER_BEHAVIORS = ['dynamic', 'automatic', 'light', 'dark'] as const;
export type WallpaperBehavior = (typeof WALLPAPER_BEHAVIORS)[number];

/** Image placement modes matching macOS Wallpaper fill options. */
export const WALLPAPER_FITS = ['fill', 'fit', 'stretch', 'center', 'tile'] as const;
export type WallpaperFit = (typeof WALLPAPER_FITS)[number];

/** Rotation cadence when wallpaper shuffle is enabled. */
export const WALLPAPER_SHUFFLE_INTERVALS = ['off', '5m', '15m', '30m', '1h', 'day'] as const;
export type WallpaperShuffleInterval = (typeof WALLPAPER_SHUFFLE_INTERVALS)[number];

/** Pool of wallpapers cycled when shuffle triggers. */
export const WALLPAPER_SHUFFLE_SCOPES = ['family', 'category', 'all'] as const;
export type WallpaperShuffleScope = (typeof WALLPAPER_SHUFFLE_SCOPES)[number];

/** System-wide appearance preference (Light, Dark, or Auto by sunrise/sunset). */
export const APPEARANCE_MODES = ['light', 'dark', 'auto'] as const;
export type AppearanceMode = (typeof APPEARANCE_MODES)[number];

/** Geographic coordinates used for astronomical sunrise/sunset calculation. */
export interface SolarLocation {
  readonly latitude: number;
  readonly longitude: number;
  readonly label?: string;
  /** Optional UTC offset in minutes for remote city presets; defaults to local timezone when near longitude. */
  readonly utcOffsetMinutes?: number;
}

/** Configuration driving automatic sunrise/sunset appearance and dynamic solar wallpapers. */
export interface SolarSchedule {
  /** `solar` calculates astronomical sunrise/sunset from coordinates; `custom` uses fixed hours. */
  readonly mode: 'solar' | 'custom';
  readonly location?: SolarLocation;
  /** Hour of day (0..24, fractional allowed) when `mode === 'custom'`. */
  readonly sunriseHour: number;
  /** Hour of day (0..24, fractional allowed) when `mode === 'custom'`. */
  readonly sunsetHour: number;
  /**
   * Optional live preview override in minutes since midnight (`0..1440`) for scrubbing through
   * day/night phases in Settings; `null` or `undefined` uses the live system clock.
   */
  readonly previewMinutes?: number | null;
}

export type SolarPhase =
  'night' | 'dawn' | 'sunrise' | 'morning' | 'day' | 'golden' | 'sunset' | 'dusk';

export interface SolarState {
  readonly date: Date;
  /** Effective local time in minutes since midnight (`0..1440`). */
  readonly minutes: number;
  /** Calculated or configured sunrise in minutes since midnight. */
  readonly sunriseMinutes: number;
  /** Calculated or configured sunset in minutes since midnight. */
  readonly sunsetMinutes: number;
  /** Solar elevation angle above the horizon in degrees (`-90..+90`). */
  readonly elevationDeg: number;
  /** Normalized daylight intensity (`0` = deep night, `1` = full daytime). */
  readonly daylight: number;
  /** Golden-hour / twilight atmospheric warmth (`0..1`, peaking around sunrise and sunset). */
  readonly warmth: number;
  readonly phase: SolarPhase;
  /** Whether Auto Appearance resolves to Dark mode at this moment. */
  readonly isDark: boolean;
  /** Next sunrise or sunset timestamp for exact timer scheduling. */
  readonly nextTransitionAt: Date;
}

export interface WallpaperGradientSpec {
  readonly angle: number;
  readonly stops: readonly WallpaperRgb[];
}

export interface WallpaperImageSpec {
  /** Full-resolution URI or filesystem path. */
  readonly src: string;
  /** Lightweight preview URI or filesystem path for grids and Mission Control. */
  readonly thumb?: string;
  /** Instant gradient backing rendered beneath the image while decoding. */
  readonly fallback: WallpaperGradientSpec;
}

export interface WallpaperSolarKeyframe {
  /** Progress around the 24h solar day (`0` = midnight, `0.25` = sunrise, `0.5` = noon, `0.75` = sunset). */
  readonly phase: number;
  readonly gradient: WallpaperGradientSpec;
  readonly tint: WallpaperRgb;
}

export interface WallpaperTintPair {
  readonly light: WallpaperRgb;
  readonly dark: WallpaperRgb;
}

export type WallpaperOrigin = 'builtin' | 'system' | 'user';

export interface WallpaperVariant {
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
  readonly fullName?: string;
  readonly category: WallpaperCategory;
  readonly kind: 'gradient' | 'image' | 'solid';
  /** Representative swatch dot when grouped inside a multi-color family (e.g. Glide). */
  readonly swatch?: WallpaperRgb;
  readonly supportsDynamic?: boolean;
  readonly light: WallpaperGradientSpec | WallpaperImageSpec;
  readonly dark: WallpaperGradientSpec | WallpaperImageSpec;
  readonly solar?: readonly WallpaperSolarKeyframe[];
  readonly tint: WallpaperTintPair;
  readonly topLuminance?: { readonly light: number; readonly dark: number };
  readonly origin?: WallpaperOrigin;
  /** Optional path on Linux/VFS disk for discovered system or user wallpapers. */
  readonly diskPath?: string;
}

export interface WallpaperFamily {
  readonly id: string;
  readonly name: string;
  readonly subtitle?: string;
  readonly category: WallpaperCategory;
  readonly defaultVariantId: string;
  readonly variants: readonly WallpaperVariant[];
}

/** Portable on-disk manifest (`wallpaper.json`) for multi-variant / dynamic packs on Linux & VFS. */
export interface WallpaperPackManifest {
  readonly schemaVersion: 1;
  readonly id: string;
  readonly name: string;
  readonly subtitle?: string;
  readonly category?: WallpaperCategory;
  readonly author?: string;
  readonly license?: string;
  readonly defaultVariant?: string;
  readonly variants: readonly {
    readonly id: string;
    readonly name: string;
    readonly fullName?: string;
    readonly swatch?: WallpaperRgb;
    readonly supportsDynamic?: boolean;
    readonly light: {
      readonly file: string;
      readonly thumb?: string;
      readonly fallback: WallpaperGradientSpec;
    };
    readonly dark: {
      readonly file: string;
      readonly thumb?: string;
      readonly fallback: WallpaperGradientSpec;
    };
    readonly tint: WallpaperTintPair;
    readonly topLuminance?: { readonly light: number; readonly dark: number };
  }[];
}

export interface WallpaperSelection {
  readonly id: string;
  readonly behavior: WallpaperBehavior;
  readonly fit: WallpaperFit;
  readonly allSpaces: boolean;
  readonly shuffle: WallpaperShuffleInterval;
  readonly shuffleScope: WallpaperShuffleScope;
  readonly folders: readonly string[];
}

export interface ResolvedWallpaperImage {
  readonly src: string;
  readonly thumb?: string;
  readonly opacity: number;
}

export interface ResolvedWallpaper {
  readonly variant: WallpaperVariant;
  readonly family: WallpaperFamily | undefined;
  readonly appearance: 'light' | 'dark';
  readonly behavior: WallpaperBehavior;
  readonly fit: WallpaperFit;
  /** Gradient or solid material (also serves as instant backing behind image wallpapers). */
  readonly backdropMaterial: GradientMaterial | SolidMaterial;
  readonly primaryImage?: ResolvedWallpaperImage;
  /** Secondary crossfade frame used during Dynamic twilight blending on dual-mode image packs. */
  readonly secondaryImage?: ResolvedWallpaperImage;
  /** Subtle warm sunrise/sunset glaze layered over Dynamic image wallpapers during golden hour. */
  readonly solarOverlay?: GradientMaterial;
  readonly tint: WallpaperRgb;
  readonly hue: WallpaperTintPair;
  readonly washHex: string;
  readonly topTone: 'light' | 'dark';
}
