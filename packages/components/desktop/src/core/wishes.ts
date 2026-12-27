/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  isIconAppearance,
  isIconTintColor,
  isIconVariation,
  type IconAppearance,
  type IconTintColor,
  type IconVariation,
} from '@kgx/icons';
import {
  normalizeCaretAnimation,
  normalizeCaretVariant,
  type CaretAnimation,
  type CaretVariant,
} from '@kgx/ir';
import { systemSwatches, type SystemAccent } from '@kgx/theme-mizu';
import { DOCK_STRENGTH } from '@kgx/shell';
import {
  DEFAULT_SOLAR_SCHEDULE,
  WALLPAPER_BEHAVIORS,
  WALLPAPER_FITS,
  WALLPAPER_SHUFFLE_INTERVALS,
  WALLPAPER_SHUFFLE_SCOPES,
  type KeyStyle,
  type SolarLocation,
  type SolarSchedule,
  type WallpaperBehavior,
  type WallpaperFit,
  type WallpaperRgb,
  type WallpaperShuffleInterval,
  type WallpaperShuffleScope,
} from '@kgx/ui';
import type { LaunchpadCell, LaunchpadPages } from '@kgx/shell';
import { DEFAULT_FONT_ROLES, type FontRoles } from './fonts.js';
import type { IconLook } from './ports.js';
import { readWidgetWishes, WIDGET_WISHES, type WidgetWishes } from '../widgets/core/wishes.js';
import {
  isWallpaper,
  syncCustomWallpapers,
  wallpaperWash,
  type CustomWallpaperRecord,
  type WallpaperName,
} from './wallpapers.js';

const isAccent = (name: string): name is SystemAccent => Object.hasOwn(systemSwatches, name);
const ACCENT_NAMES: readonly SystemAccent[] = Object.keys(systemSwatches).filter(isAccent);

/** What is behind the parts of a window that let it through: sidebars above all. */
export const WINDOW_MATERIALS = ['glass', 'vibrancy', 'solid'] as const;
export type WindowMaterial = (typeof WINDOW_MATERIALS)[number];

/** What the menu bar lies on where no window is under it. */
export const BAR_MATERIALS = ['none', 'glass', 'solid'] as const;
export type BarMaterial = (typeof BAR_MATERIALS)[number];

/** `theme` is the accent that the design itself has. */
export const ACCENTS = ['theme', ...ACCENT_NAMES] as const;
export type Accent = (typeof ACCENTS)[number];

/** What is written on the accent; `auto` is what reads best on it. */
export const ACCENT_INKS = ['auto', 'white', 'black'] as const;
export type AccentInk = (typeof ACCENT_INKS)[number];

/** The caret of every text field and of every program that writes. */
export interface CaretWish {
  readonly variant: CaretVariant;
  readonly animation: CaretAnimation;
  /** Beside letters of the usual size; it grows with them. */
  readonly width: number;
  readonly color: 'accent' | 'text';
}

/** How keys are written, and which are the usual ones; `auto` goes by the computer. */
export const KEYBOARDS = ['auto', 'command', 'control'] as const;
export type Keyboard = (typeof KEYBOARDS)[number];

/** The style of the keys, or nothing where the computer says it. */
export const keyStyle = ({ keyboard }: Pick<Wishes, 'keyboard'>): KeyStyle | undefined =>
  keyboard === 'auto' ? undefined : keyboard;

/** What the search may do beyond this computer. All of it is off until the person says so. */
export interface SearchWishes {
  /** Folders that are not looked into: paths, or names that a folder may have anywhere. */
  readonly without: readonly string[];
  /** Rates of currencies are fetched once a day. */
  readonly rates: boolean;
  /** The server of the assistant; it is off while there is none. Its key is a secret and not here. */
  readonly address: string;
  readonly model: string;
  /** The address that notes may be sent to. Another address needs another yes. */
  readonly notesTo: string;
}

export interface Wishes {
  readonly dark: boolean;
  /** Automatically switches Light and Dark appearance at astronomical sunrise and sunset. */
  readonly autoAppearance: boolean;
  /** Solar coordinates or custom sunrise/sunset hours driving Auto appearance & Dynamic wallpapers. */
  readonly solar: SolarSchedule;
  readonly accent: Accent;
  readonly onAccent: AccentInk;
  /** The accents, the tags and all other named colours lean to the wallpaper. */
  readonly tintColors: boolean;
  readonly caret: CaretWish;
  readonly icons: IconAppearance;
  readonly tint: IconTintColor;
  /** Whether clear and tinted icons are light or dark; `auto` goes with the rest. */
  readonly shade: IconVariation;
  readonly wallpaper: WallpaperName;
  /** Dynamic (solar), Automatic (follows theme), Light (Still), or Dark (Still). */
  readonly wallpaperBehavior: WallpaperBehavior;
  /** Fill Screen, Fit to Screen, Stretch, Center, or Tile for image wallpapers. */
  readonly wallpaperFit: WallpaperFit;
  /** Mirrors macOS "Show on all Spaces": true applies one wallpaper across every desktop. */
  readonly wallpaperAllSpaces: boolean;
  readonly wallpaperShuffle: WallpaperShuffleInterval;
  readonly wallpaperShuffleScope: WallpaperShuffleScope;
  /** Additional user folders scanned for wallpapers (e.g. `~/Pictures/Wallpapers`). */
  readonly wallpaperFolders: readonly string[];
  /** User-imported custom image wallpapers kept in sync across shell and settings processes. */
  readonly customWallpapers: readonly CustomWallpaperRecord[];
  readonly material: WindowMaterial;
  readonly bar: BarMaterial;
  /** How frosted all glass of the shell is, from 0 to 1. */
  readonly strength: number;
  /** Interface colour contrast, from 0 (standard) to 1 (maximum, pitch-black dark surfaces). */
  readonly contrast: number;
  /** Windows take a little of the colour of the wallpaper. */
  readonly tintWindows: boolean;
  readonly dock: {
    readonly apps: readonly string[];
    readonly tile: number;
    readonly magnification: number;
    readonly autoHide: boolean;
  };
  readonly launchpad: LaunchpadPages;
  readonly keyboard: Keyboard;
  /** The keys that differ from those the shell comes with, by command. */
  readonly keys: Readonly<Record<string, readonly string[]>>;
  /** No banners: they go to the Notification Center at once. */
  readonly quiet: boolean;
  /** Active system typography families (UI, Monospace, Emoji). */
  readonly fonts: FontRoles;
  readonly search: SearchWishes;
  /** Desktop & Notification Center widgets visibility and dimming preferences. */
  readonly widgets: WidgetWishes;
}

export const WISHES: Wishes = {
  dark: false,
  autoAppearance: false,
  solar: DEFAULT_SOLAR_SCHEDULE,
  accent: 'Blue',
  onAccent: 'auto',
  tintColors: true,
  caret: { variant: 'plain', animation: 'pulse', width: 2, color: 'accent' },
  icons: 'default',
  tint: 'automatic',
  shade: 'auto',
  wallpaper: 'dawn',
  wallpaperBehavior: 'automatic',
  wallpaperFit: 'fill',
  wallpaperAllSpaces: true,
  wallpaperShuffle: 'off',
  wallpaperShuffleScope: 'family',
  wallpaperFolders: [],
  customWallpapers: [],
  material: 'vibrancy',
  bar: 'none',
  strength: DOCK_STRENGTH,
  contrast: 0.5,
  tintWindows: true,
  dock: { apps: [], tile: 56, magnification: 1.5, autoHide: false },
  launchpad: [],
  keyboard: 'auto',
  keys: {},
  quiet: false,
  fonts: DEFAULT_FONT_ROLES,
  search: { without: [], rates: false, address: '', model: '', notesTo: '' },
  widgets: WIDGET_WISHES,
};

/** The look of icons that the person has chosen. The shade counts where a look has two. */
export function iconLook({
  icons,
  tint,
  shade,
  dark,
  tintWindows,
  wallpaper,
}: Pick<Wishes, 'icons' | 'tint' | 'shade' | 'dark' | 'tintWindows' | 'wallpaper'>): IconLook {
  const own = shade !== 'auto' && (icons === 'clear' || icons === 'tinted');
  const resolvedDark = own ? shade === 'dark' : dark;
  const wash =
    (resolvedDark || icons === 'dark') && tintWindows ? wallpaperWash(wallpaper) : undefined;
  return {
    appearance: icons,
    tint,
    dark: resolvedDark,
    ...(wash ? { wash } : {}),
  };
}

type Fields = Readonly<Record<string, unknown>>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const texts = (value: unknown): readonly string[] | undefined =>
  Array.isArray(value) ? value.filter(isText) : undefined;
const text = (value: unknown, or: string): string => (isText(value) ? value.slice(0, 500) : or);
const flag = (value: unknown, or: boolean): boolean => (typeof value === 'boolean' ? value : or);
const number = (value: unknown, or: number, low: number, high: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high ? value : or;

function rgbOf(value: unknown): WallpaperRgb | undefined {
  if (!Array.isArray(value) || value.length !== 3) return undefined;
  const [r, g, b] = value;
  if (typeof r !== 'number' || typeof g !== 'number' || typeof b !== 'number') return undefined;
  if (![r, g, b].every((c) => Number.isFinite(c) && c >= 0 && c <= 255)) return undefined;
  return [Math.round(r), Math.round(g), Math.round(b)];
}

function readLocation(value: unknown): SolarLocation | undefined {
  if (!isFields(value)) return undefined;
  const { latitude, longitude, label, utcOffsetMinutes } = value;
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return undefined;
  }
  return {
    latitude,
    longitude,
    ...(isText(label) && label.length > 0 ? { label: label.slice(0, 80) } : {}),
    ...(typeof utcOffsetMinutes === 'number' &&
    Number.isFinite(utcOffsetMinutes) &&
    utcOffsetMinutes >= -720 &&
    utcOffsetMinutes <= 840
      ? { utcOffsetMinutes }
      : {}),
  };
}

function readSolar(value: unknown, or: SolarSchedule): SolarSchedule {
  if (!isFields(value)) return or;
  const mode = value.mode === 'custom' || value.mode === 'solar' ? value.mode : or.mode;
  const sunriseHour = number(value.sunriseHour, or.sunriseHour, 0, 23.5);
  const sunsetHour = number(value.sunsetHour, or.sunsetHour, 0.5, 24);
  const location =
    value.location === null
      ? undefined
      : value.location === undefined
        ? or.location
        : (readLocation(value.location) ?? or.location);
  const previewMinutes =
    value.previewMinutes === null
      ? null
      : typeof value.previewMinutes === 'number' &&
          Number.isFinite(value.previewMinutes) &&
          value.previewMinutes >= 0 &&
          value.previewMinutes <= 1440
        ? value.previewMinutes
        : value.previewMinutes === undefined
          ? (or.previewMinutes ?? null)
          : (or.previewMinutes ?? null);
  return {
    mode,
    ...(location ? { location } : {}),
    sunriseHour: Math.min(sunriseHour, sunsetHour - 0.5),
    sunsetHour: Math.max(sunsetHour, sunriseHour + 0.5),
    previewMinutes,
  };
}

function readCustomWallpapers(
  value: unknown,
  or: readonly CustomWallpaperRecord[],
): readonly CustomWallpaperRecord[] {
  if (!Array.isArray(value)) return or;
  const out: CustomWallpaperRecord[] = [];
  for (const item of value.slice(0, 64)) {
    if (!isFields(item)) continue;
    if (!isText(item.id) || !isText(item.name) || !isText(item.src)) continue;
    const id = item.id.slice(0, 120);
    const name = item.name.slice(0, 120);
    const src = item.src;
    if (id.length === 0 || name.length === 0 || src.length === 0) continue;
    const tint = rgbOf(item.tint);
    const darkTint = rgbOf(item.darkTint);
    out.push({
      id,
      name,
      src,
      ...(isText(item.thumb) && item.thumb.length > 0 ? { thumb: item.thumb } : {}),
      ...(isText(item.darkSrc) && item.darkSrc.length > 0 ? { darkSrc: item.darkSrc } : {}),
      ...(isText(item.darkThumb) && item.darkThumb.length > 0 ? { darkThumb: item.darkThumb } : {}),
      ...(tint ? { tint } : {}),
      ...(darkTint ? { darkTint } : {}),
      ...(typeof item.topLuminance === 'number' &&
      Number.isFinite(item.topLuminance) &&
      item.topLuminance >= 0 &&
      item.topLuminance <= 255
        ? { topLuminance: item.topLuminance }
        : {}),
      ...(isText(item.diskPath) && item.diskPath.length > 0
        ? { diskPath: item.diskPath.slice(0, 500) }
        : {}),
    });
  }
  return out;
}

function cellOf(value: unknown): readonly LaunchpadCell[] {
  if (isText(value)) return [value];
  if (!isFields(value) || !isText(value.id) || !isText(value.name)) return [];
  const { id, name } = value;
  return [{ kind: 'folder', id, name, apps: texts(value.apps) ?? [] }];
}

/** Takes what is good of a saved text, and the shell's own choice for the rest. */
export function readWishes(value: unknown, or: Wishes = WISHES): Wishes {
  if (!isFields(value)) return or;
  const dock = isFields(value.dock) ? value.dock : {};
  const keys = isFields(value.keys) ? value.keys : {};
  const caret = isFields(value.caret) ? value.caret : {};
  const fonts = isFields(value.fonts) ? value.fonts : {};
  const search = isFields(value.search) ? value.search : {};
  // One-time migration for profiles saved before the Fonts app existed: add Fonts to Dock once.
  const rawDockApps = texts(dock.apps) ?? or.dock.apps;
  const dockApps =
    value.fonts === undefined &&
    or.dock.apps.includes('fonts') &&
    !rawDockApps.includes('fonts') &&
    rawDockApps.length > 0
      ? (() => {
          const idx = rawDockApps.indexOf('settings');
          return idx >= 0
            ? [...rawDockApps.slice(0, idx), 'fonts', ...rawDockApps.slice(idx)]
            : [...rawDockApps, 'fonts'];
        })()
      : rawDockApps;
  const customWallpapers = readCustomWallpapers(value.customWallpapers, or.customWallpapers);
  if (customWallpapers.length > 0) syncCustomWallpapers(customWallpapers);
  const wallpaper =
    isText(value.wallpaper) &&
    (isWallpaper(value.wallpaper) || customWallpapers.some((item) => item.id === value.wallpaper))
      ? value.wallpaper
      : or.wallpaper;
  return {
    dark: flag(value.dark, or.dark),
    autoAppearance: flag(value.autoAppearance, or.autoAppearance),
    solar: readSolar(value.solar, or.solar),
    accent: ACCENTS.find((name) => name === value.accent) ?? or.accent,
    onAccent: ACCENT_INKS.find((name) => name === value.onAccent) ?? or.onAccent,
    tintColors: flag(value.tintColors, or.tintColors),
    caret: {
      variant: normalizeCaretVariant(caret.variant) ?? or.caret.variant,
      animation: normalizeCaretAnimation(caret.animation) ?? or.caret.animation,
      width: number(caret.width, or.caret.width, 1, 6),
      color: caret.color === 'text' || caret.color === 'accent' ? caret.color : or.caret.color,
    },
    icons: isIconAppearance(value.icons) ? value.icons : or.icons,
    tint: isIconTintColor(value.tint) ? value.tint : or.tint,
    shade: isIconVariation(value.shade) ? value.shade : or.shade,
    wallpaper,
    wallpaperBehavior:
      WALLPAPER_BEHAVIORS.find((item) => item === value.wallpaperBehavior) ?? or.wallpaperBehavior,
    wallpaperFit: WALLPAPER_FITS.find((item) => item === value.wallpaperFit) ?? or.wallpaperFit,
    wallpaperAllSpaces: flag(value.wallpaperAllSpaces, or.wallpaperAllSpaces),
    wallpaperShuffle:
      WALLPAPER_SHUFFLE_INTERVALS.find((item) => item === value.wallpaperShuffle) ??
      or.wallpaperShuffle,
    wallpaperShuffleScope:
      WALLPAPER_SHUFFLE_SCOPES.find((item) => item === value.wallpaperShuffleScope) ??
      or.wallpaperShuffleScope,
    wallpaperFolders: (texts(value.wallpaperFolders) ?? or.wallpaperFolders)
      .slice(0, 32)
      .map((dir) => dir.slice(0, 500)),
    customWallpapers,
    material: WINDOW_MATERIALS.find((name) => name === value.material) ?? or.material,
    bar: BAR_MATERIALS.find((name) => name === value.bar) ?? or.bar,
    strength: number(value.strength, or.strength, 0, 1),
    contrast: number(value.contrast, or.contrast, 0, 1),
    tintWindows: flag(value.tintWindows, or.tintWindows),
    dock: {
      apps: dockApps,
      tile: number(dock.tile, or.dock.tile, 24, 128),
      magnification: number(dock.magnification, or.dock.magnification, 1, 3),
      autoHide: flag(dock.autoHide, or.dock.autoHide),
    },
    launchpad: Array.isArray(value.launchpad)
      ? value.launchpad.map((page) => (Array.isArray(page) ? page.flatMap(cellOf) : []))
      : or.launchpad,
    keyboard: KEYBOARDS.find((name) => name === value.keyboard) ?? or.keyboard,
    keys: Object.fromEntries(
      Object.entries(keys).flatMap(([command, names]) => {
        const list = texts(names);
        return list ? [[command, list]] : [];
      }),
    ),
    quiet: flag(value.quiet, or.quiet),
    fonts: {
      ui: text(fonts.ui, or.fonts.ui).trim() || or.fonts.ui,
      mono: text(fonts.mono, or.fonts.mono).trim() || or.fonts.mono,
      emoji: text(fonts.emoji, or.fonts.emoji).trim() || or.fonts.emoji,
    },
    search: {
      without: texts(search.without) ?? or.search.without,
      rates: flag(search.rates, or.search.rates),
      address: text(search.address, or.search.address),
      model: text(search.model, or.search.model),
      notesTo: text(search.notesTo, or.search.notesTo),
    },
    widgets: readWidgetWishes(value.widgets, or.widgets),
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
      launchpad: wishes.launchpad,
      keyboard: wishes.keyboard,
      keys: wishes.keys,
      quiet: wishes.quiet,
      search: wishes.search,
      widgets: wishes.widgets,
    },
  };
}

/** Merges domain config files (`appearance`, `wallpaper`, `desktop`) back into a validated `Wishes`. */
export function mergeWishesConfig(
  domains: Partial<Record<keyof SplitSystemConfig, unknown>>,
  fallback: Wishes = WISHES,
): Wishes {
  const combined: Record<string, unknown> = {};
  for (const part of [domains.appearance, domains.wallpaper, domains.desktop]) {
    if (isFields(part)) Object.assign(combined, part);
  }
  return readWishes(combined, fallback);
}
