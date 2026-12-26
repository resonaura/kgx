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
import type { KeyStyle } from '@kgx/ui';
import type { LaunchpadCell, LaunchpadPages } from '@kgx/shell';
import type { IconLook } from './ports.js';
import { isWallpaper, wallpaperWash, type WallpaperName } from './wallpapers.js';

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

/** What the person has chosen for the shell. */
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
  readonly search: SearchWishes;
}

export const WISHES: Wishes = {
  dark: false,
  accent: 'Blue',
  onAccent: 'auto',
  tintColors: true,
  caret: { variant: 'plain', animation: 'pulse', width: 2, color: 'accent' },
  icons: 'default',
  tint: 'automatic',
  shade: 'auto',
  wallpaper: 'dawn',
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
  search: { without: [], rates: false, address: '', model: '', notesTo: '' },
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
  const wash = dark && tintWindows ? wallpaperWash(wallpaper) : undefined;
  return {
    appearance: icons,
    tint,
    dark: own ? shade === 'dark' : dark,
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
  typeof value === 'number' && value >= low && value <= high ? value : or;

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
  const search = isFields(value.search) ? value.search : {};
  return {
    dark: flag(value.dark, or.dark),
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
    wallpaper: isWallpaper(value.wallpaper) ? value.wallpaper : or.wallpaper,
    material: WINDOW_MATERIALS.find((name) => name === value.material) ?? or.material,
    bar: BAR_MATERIALS.find((name) => name === value.bar) ?? or.bar,
    strength: number(value.strength, or.strength, 0, 1),
    contrast: number(value.contrast, or.contrast, 0, 1),
    tintWindows: flag(value.tintWindows, or.tintWindows),
    dock: {
      apps: texts(dock.apps) ?? or.dock.apps,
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
    search: {
      without: texts(search.without) ?? or.search.without,
      rates: flag(search.rates, or.search.rates),
      address: text(search.address, or.search.address),
      model: text(search.model, or.search.model),
      notesTo: text(search.notesTo, or.search.notesTo),
    },
  };
}
