/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  isIconAppearance, isIconTintColor, isIconVariation,
  type IconAppearance, type IconTintColor, type IconVariation,
} from '@kgx/icons';
import {
  normalizeCaretAnimation, normalizeCaretVariant,
  type CaretAnimation, type CaretVariant,
} from '@kgx/ir';
import { systemSwatches, type SystemAccent } from '@kgx/theme-mizu';
import { DOCK_STRENGTH, type DockSide, type LaunchpadCell, type LaunchpadPages } from '@kgx/shell';
import {
  DEFAULT_SOLAR_SCHEDULE, WALLPAPER_BEHAVIORS, WALLPAPER_FITS,
  WALLPAPER_SHUFFLE_INTERVALS, WALLPAPER_SHUFFLE_SCOPES,
  type KeyStyle, type SolarLocation, type SolarSchedule,
  type WallpaperBehavior, type WallpaperFit, type WallpaperRgb,
  type WallpaperShuffleInterval, type WallpaperShuffleScope,
} from '@kgx/ui';
import { DEFAULT_FONT_ROLES, type FontRoles } from './fonts.js';
import type { IconLook } from './ports.js';
import { MENU, OPTIONS, readMenu, readOptions, type MenuPreferences } from '../settings/preferences.js';
import { TIME_LOCALE, readTimeLocale, type TimeLocale } from '../locale/state.js';
import { LOCK, readLock, type LockPreferences } from '../lock/preferences.js';
import { APPLE, readAppleWishes, type AppleWishes } from '../system/apple.js';
import { DESK, readDesk, type DeskWishes, DOCK_SIDES } from '../system/desk.js';
import { MOUSE, TRACKPAD, readMouseWishes, readTrackpadWishes, type MouseWishes, type TrackpadWishes } from '../system/pointer.js';
import { readSight, SIGHT, type SightWishes } from '../system/sight.js';
import { readWifiWishes, WIFI_WISHES, type WifiWishes } from '../wireless/wifi.js';
import { readWidgetWishes, WIDGET_WISHES, type WidgetWishes } from '../widgets/core/wishes.js';
import {
  isWallpaper, syncCustomWallpapers, wallpaperWash,
  type CustomWallpaperRecord, type WallpaperName,
} from './wallpapers.js';

const isAccent = (name: string): name is SystemAccent => Object.hasOwn(systemSwatches, name);
const ACCENT_NAMES: readonly SystemAccent[] = Object.keys(systemSwatches).filter(isAccent);

/** What is behind the parts of a window that let it through: sidebars above all. */
export const WINDOW_MATERIALS = ['glass', 'vibrancy', 'solid'] as const;
export type WindowMaterial = (typeof WINDOW_MATERIALS)[number];

/** What the menu bar lies on where no window is under it. */
export const BAR_MATERIALS = ['none', 'glass', 'solid'] as const;
export type BarMaterial = (typeof BAR_MATERIALS)[number];

/** Whether third-party and CSD windows draw their own titlebar or use YuzuOS frames. */
export const WINDOW_DECORATIONS = ['automatic', 'system'] as const;
export type WindowDecorationsMode = (typeof WINDOW_DECORATIONS)[number];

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

/** Action performed on a solo tap of the Fn / Globe key. */
export const FN_KEY_ACTIONS = ['input-source', 'emoji', 'none'] as const;
export type FnKeyAction = (typeof FN_KEY_ACTIONS)[number];

/** Keys that a saved shell may still give to a desktop, and that arrange windows now. */
const MOVED_KEYS: Readonly<Record<string, string>> = {
  'space-left': 'ctrl-alt-left',
  'space-right': 'ctrl-alt-right',
};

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

import { WHISPER, readWhisperWishes, type SplitSystemConfig, type WhisperWishes } from './split.js';
export {
  splitWishesConfig, WHISPER, WHISPER_MODELS, WHISPER_PRIORITIES,
  type SplitSystemConfig, type WhisperModelId, type WhisperPriority, type WhisperWishes,
} from './split.js';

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
  /** `automatic` honours client CSD (with synced traffic lights); `system` forces YuzuOS frames. */
  readonly windowDecorations: WindowDecorationsMode;
  /** How frosted all glass of the shell is, from 0 to 1. */
  readonly strength: number;
  /** Interface colour contrast, from 0 (standard) to 1 (maximum, pitch-black dark surfaces). */
  readonly contrast: number;
  /** Windows take a little of the colour of the wallpaper. */
  readonly tintWindows: boolean;
  readonly dock: {
    /** The edge of the screen it is at. */
    readonly side: DockSide;
    readonly apps: readonly string[];
    readonly tile: number;
    readonly magnification: number;
    readonly autoHide: boolean;
  };
  readonly desk: DeskWishes;
  readonly sight: SightWishes;
  readonly wifi: WifiWishes;
  readonly launchpad: LaunchpadPages;
  readonly keyboard: Keyboard;
  /** Action triggered by a solo tap of the Fn / Globe key (`Change Input Source` by default). */
  readonly fnKeyAction: FnKeyAction;
  /** The keys that differ from those the shell comes with, by command. */
  readonly keys: Readonly<Record<string, readonly string[]>>;
  /** Live configuration for mice and other non-touchpad pointer devices. */
  readonly mouse: MouseWishes;
  /** Live configuration for built-in and external trackpads. */
  readonly trackpad: TrackpadWishes;
  /** No banners: they go to the Notification Center at once. */
  readonly quiet: boolean;
  readonly apple: AppleWishes;
  /** Active system typography families (UI, Monospace, Emoji). */
  readonly fonts: FontRoles;
  readonly search: SearchWishes;
  /** Desktop & Notification Center widgets visibility and dimming preferences. */
  readonly timeLocale: TimeLocale;
  readonly menu: MenuPreferences;
  readonly options: typeof OPTIONS;
  readonly lock: LockPreferences;
  readonly widgets: WidgetWishes;
  readonly whisper: WhisperWishes;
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
  windowDecorations: 'automatic',
  strength: DOCK_STRENGTH,
  contrast: 0.5,
  tintWindows: true,
  dock: { side: 'bottom', apps: [], tile: 56, magnification: 1.5, autoHide: false },
  desk: DESK,
  sight: SIGHT,
  wifi: WIFI_WISHES,
  launchpad: [],
  keyboard: 'auto',
  fnKeyAction: 'input-source',
  keys: {},
  mouse: MOUSE,
  trackpad: TRACKPAD,
  quiet: false,
  apple: APPLE,
  fonts: DEFAULT_FONT_ROLES,
  search: { without: [], rates: false, address: '', model: '', notesTo: '' },
  timeLocale: TIME_LOCALE,
  menu: MENU,
  options: OPTIONS,
  lock: LOCK,
  widgets: WIDGET_WISHES,
  whisper: WHISPER,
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

const inRange = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high;

function readLocation(value: unknown): SolarLocation | undefined {
  if (!isFields(value)) return undefined;
  const { latitude, longitude, label, utcOffsetMinutes } = value;
  if (!inRange(latitude, -90, 90) || !inRange(longitude, -180, 180)) return undefined;
  return {
    latitude,
    longitude,
    ...(isText(label) && label.length > 0 ? { label: label.slice(0, 80) } : {}),
    ...(inRange(utcOffsetMinutes, -720, 840) ? { utcOffsetMinutes } : {}),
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
    if (!isFields(item) || !isText(item.id) || !isText(item.name) || !isText(item.src)) continue;
    const [id, name, src] = [item.id.slice(0, 120), item.name.slice(0, 120), item.src];
    if (!id || !name || !src) continue;
    const [tint, darkTint] = [rgbOf(item.tint), rgbOf(item.darkTint)];
    const topLum =
      typeof item.topLuminance === 'number' &&
      Number.isFinite(item.topLuminance) &&
      item.topLuminance >= 0 &&
      item.topLuminance <= 255
        ? item.topLuminance
        : undefined;
    out.push({
      id,
      name,
      src,
      ...(isText(item.thumb) && item.thumb ? { thumb: item.thumb } : {}),
      ...(isText(item.darkSrc) && item.darkSrc ? { darkSrc: item.darkSrc } : {}),
      ...(isText(item.darkThumb) && item.darkThumb ? { darkThumb: item.darkThumb } : {}),
      ...(tint ? { tint } : {}),
      ...(darkTint ? { darkTint } : {}),
      ...(topLum !== undefined ? { topLuminance: topLum } : {}),
      ...(isText(item.diskPath) && item.diskPath ? { diskPath: item.diskPath.slice(0, 500) } : {}),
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
    windowDecorations:
      WINDOW_DECORATIONS.find((name) => name === value.windowDecorations) ?? or.windowDecorations,
    strength: number(value.strength, or.strength, 0, 1),
    contrast: number(value.contrast, or.contrast, 0, 1),
    tintWindows: flag(value.tintWindows, or.tintWindows),
    dock: {
      side: DOCK_SIDES.find((side) => side === dock.side) ?? or.dock.side,
      apps: dockApps,
      tile: number(dock.tile, or.dock.tile, 24, 128),
      magnification: number(dock.magnification, or.dock.magnification, 1, 3),
      autoHide: flag(dock.autoHide, or.dock.autoHide),
    },
    desk: readDesk(value.desk, or.desk),
    sight: readSight(value.sight, or.sight),
    wifi: readWifiWishes(value.wifi, or.wifi),
    launchpad: Array.isArray(value.launchpad)
      ? value.launchpad.map((page) => (Array.isArray(page) ? page.flatMap(cellOf) : []))
      : or.launchpad,
    keyboard: KEYBOARDS.find((name) => name === value.keyboard) ?? or.keyboard,
    fnKeyAction: FN_KEY_ACTIONS.find((name) => name === value.fnKeyAction) ?? or.fnKeyAction,
    keys: Object.fromEntries(
      Object.entries(keys).flatMap(([command, names]) => {
        const list = texts(names)?.filter((name) => MOVED_KEYS[command] !== name);
        return list ? [[command, list]] : [];
      }),
    ),
    mouse: readMouseWishes(value.mouse, or.mouse),
    trackpad: readTrackpadWishes(value.trackpad, or.trackpad),
    quiet: flag(value.quiet, or.quiet),
    apple: readAppleWishes(value.apple, or.apple),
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
    timeLocale: readTimeLocale(
      value.timeLocale ??
        (isFields(value.lock) && typeof value.lock.hour24 === 'boolean'
          ? { is24HourTime: value.lock.hour24, show24HourOnLockScreen: value.lock.hour24 }
          : undefined),
      or.timeLocale,
    ),
    menu: readMenu(value.menu, or.menu, value.lock),
    options: readOptions(value.options, or.options),
    lock: readLock(value.lock, or.lock),
    widgets: readWidgetWishes(value.widgets, or.widgets),
    whisper: readWhisperWishes(value.whisper, or.whisper),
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
