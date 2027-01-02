/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { rgba, type ColorValue, type GradientMaterial, type SolidMaterial } from '@kgx/ir';
import type { SwatchTint } from '@kgx/theme-mizu';
import {
  computeSolarState,
  createCustomImageVariant,
  DEFAULT_SOLAR_SCHEDULE,
  getGlobalWallpaperManager,
  getGlobalWallpaperRegistry,
  resolveWallpaper,
  rgbToHex,
  type ResolvedWallpaper,
  type SolarSchedule,
  type SolarState,
  type WallpaperBehavior,
  type WallpaperFamily,
  type WallpaperFit,
  type WallpaperRegistry,
  type WallpaperRgb,
  type WallpaperVariant,
  type WindowTint,
} from '@kgx/ui';

export type WallpaperName = string;

/** Serializable user-added custom photo wallpaper persisted in `wallpaper.json` and over IPC. */
export interface CustomWallpaperRecord {
  readonly id: string;
  readonly name: string;
  readonly src: string;
  readonly thumb?: string;
  readonly darkSrc?: string;
  readonly darkThumb?: string;
  readonly tint?: WallpaperRgb;
  readonly darkTint?: WallpaperRgb;
  readonly topLuminance?: number;
  readonly diskPath?: string;
}

/** Built-in and quick-pick wallpaper entries, kept backward-compatible with legacy callers. */
export const WALLPAPERS: readonly { readonly id: WallpaperName; readonly name: string }[] = [
  { id: 'glide-ocean', name: 'Glide · Ocean' },
  { id: 'glide-copper', name: 'Glide · Copper' },
  { id: 'glide-forest', name: 'Glide · Forest' },
  { id: 'glide-iris', name: 'Glide · Iris' },
  { id: 'glide-petrol', name: 'Glide · Petrol' },
  { id: 'glide-slate', name: 'Glide · Slate' },
  { id: 'glide-graphite', name: 'Glide · Graphite' },
  { id: 'pacific-moraine-lake', name: 'Moraine Lake' },
  { id: 'pacific-lake-louise', name: 'Lake Louise' },
  { id: 'pacific-sunset-pass', name: 'Sunset Pass' },
  { id: 'pacific-wedgemount-lake', name: 'Wedgemount Lake' },
  { id: 'pacific-the-lions', name: 'The Lions' },
  { id: 'pacific-point-atkinson', name: 'Point Atkinson' },
  { id: 'pacific-vancouver-island', name: 'Vancouver Island' },
  { id: 'pacific-cascade-falls', name: 'Cascade Falls' },
  { id: 'pacific-helmcken-falls', name: 'Helmcken Falls' },
  { id: 'pacific-whale-fluke', name: 'Pacific Whale' },
  { id: 'dawn', name: 'Dawn' },
  { id: 'solstice', name: 'Solstice' },
  { id: 'dune', name: 'Dune' },
  { id: 'yuzu', name: 'Yuzu' },
  { id: 'sea', name: 'Sea' },
  { id: 'stone', name: 'Stone' },
  { id: 'aurora', name: 'Aurora' },
  { id: 'blush', name: 'Blush' },
];

export const wallpaperRegistry = (): WallpaperRegistry => getGlobalWallpaperRegistry();

export const wallpaperFamilies = (): readonly WallpaperFamily[] =>
  getGlobalWallpaperRegistry().listFamilies();

export const isWallpaper = (value: unknown): value is WallpaperName =>
  typeof value === 'string' && value.length > 0 && getGlobalWallpaperRegistry().has(value);

/** Synchronizes persisted user custom wallpapers into the global `WallpaperRegistry`. */
export function syncCustomWallpapers(
  records: readonly CustomWallpaperRecord[],
  registry: WallpaperRegistry = getGlobalWallpaperRegistry(),
): void {
  const wanted = new Set(records.map((entry) => entry.id));
  for (const existing of registry.listVariants('custom')) {
    if (existing.origin === 'user' && !wanted.has(existing.id)) {
      registry.removeVariant(existing.id);
    }
  }
  for (const record of records) {
    const prev = registry.get(record.id);
    if (
      prev &&
      prev.name === record.name &&
      prev.diskPath === record.diskPath &&
      prev.kind === 'image' &&
      'src' in prev.light &&
      prev.light.src === record.src
    ) {
      continue;
    }
    const preservedTopLum =
      record.topLuminance ??
      (prev?.kind === 'image' && 'src' in prev.light && prev.light.src === record.src
        ? prev.topLuminance?.light
        : undefined);
    const preservedTint =
      record.tint ??
      (prev?.kind === 'image' && 'src' in prev.light && prev.light.src === record.src
        ? prev.tint.light
        : undefined);
    registry.registerVariant(
      createCustomImageVariant({
        ...record,
        ...(preservedTopLum !== undefined ? { topLuminance: preservedTopLum } : {}),
        ...(preservedTint !== undefined ? { tint: preservedTint } : {}),
        origin: 'user',
        familyId: 'custom-photos',
      }),
      { name: 'Your Photos', subtitle: 'Custom images and folders' },
    );
  }
}

const variantOf = (name: WallpaperName): WallpaperVariant => {
  const registry = getGlobalWallpaperRegistry();
  return registry.get(name) ?? registry.get('dawn') ?? registry.listVariants()[0]!;
};

export function resolveDesktopWallpaper(
  name: WallpaperName,
  options: {
    readonly dark: boolean;
    readonly behavior?: WallpaperBehavior;
    readonly fit?: WallpaperFit;
    readonly solar?: SolarState;
    readonly solarSchedule?: SolarSchedule;
  },
): ResolvedWallpaper {
  const registry = getGlobalWallpaperRegistry();
  const variant = variantOf(name);
  const solar =
    options.solar ?? computeSolarState(new Date(), options.solarSchedule ?? DEFAULT_SOLAR_SCHEDULE);
  return resolveWallpaper({
    variant,
    family: registry.getFamily(variant.familyId),
    systemDark: options.dark,
    behavior: options.behavior ?? 'automatic',
    fit: options.fit ?? 'fill',
    solar,
  });
}

export function wallpaperMaterial(
  name: WallpaperName,
  dark: boolean,
  behavior: WallpaperBehavior = 'automatic',
  solar?: SolarState,
): GradientMaterial | SolidMaterial {
  return resolveDesktopWallpaper(name, { dark, behavior, solar }).backdropMaterial;
}

const colorOf = ([red, green, blue]: WallpaperRgb): ColorValue => rgba(red, green, blue);
/** How much more of it windows take than of an accent. */
const TINT_STRENGTH = { light: 1.6, dark: 2.6 } as const;

const tintCache = new Map<string, WindowTint>();

/** The colour of a wallpaper for the windows over it. Stable identity for identical RGB/mode. */
export function wallpaperTint(
  name: WallpaperName,
  dark: boolean,
  behavior: WallpaperBehavior = 'automatic',
  solar?: SolarState,
): WindowTint | undefined {
  const resolved = resolveDesktopWallpaper(name, { dark, behavior, solar });
  const rgb = resolved.tint;
  const key = `${dark ? 'd' : 'l'}:${rgb[0]},${rgb[1]},${rgb[2]}`;
  const cached = tintCache.get(key);
  if (cached) return cached;
  const made: WindowTint = {
    color: colorOf(rgb),
    strength: TINT_STRENGTH[dark ? 'dark' : 'light'],
  };
  if (tintCache.size > 256) tintCache.clear();
  tintCache.set(key, made);
  return made;
}

/** What the named colours lean to over a wallpaper. */
export const wallpaperHue = (name: WallpaperName): SwatchTint => variantOf(name).tint;

/** The colour that dark icons take on over a wallpaper, as a hex colour. */
export const wallpaperWash = (name: WallpaperName): string => rgbToHex(variantOf(name).tint.dark);

const TRASH_TINT_MIN_SAT = 0.45;
const TRASH_TINT_MIN_CHROMA = 0.115;
const GLIDE_TINT_MIN_CHROMA = 0.04;

/**
 * Returns `true` when Trash may take on the wallpaper's colour in Clear Dark mode:
 * structured colour collections such as Glide (excluding neutral monochrome variants),
 * or vivid gradients / solid colours — never photographic wallpapers (`pictures` / `custom`).
 */
export function allowsTrashWallpaperTint(name: WallpaperName): boolean {
  const variant = variantOf(name);
  if (variant.category === 'pictures' || variant.category === 'custom') return false;
  const [r, g, b] = variant.tint.dark;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return false;
  const sat = (max - min) / max;
  const chroma = (max - min) / 255;
  if (variant.category === 'collections') return chroma >= GLIDE_TINT_MIN_CHROMA;
  return sat >= TRASH_TINT_MIN_SAT && chroma >= TRASH_TINT_MIN_CHROMA;
}

/** The mode in which text reads on the top of a wallpaper, for the menu bar. */
export function wallpaperTop(
  name: WallpaperName,
  dark: boolean,
  behavior: WallpaperBehavior = 'automatic',
  solar?: SolarState,
): 'light' | 'dark' {
  return resolveDesktopWallpaper(name, { dark, behavior, solar }).topTone;
}

/** Re-export of the global manager so hosts and shell stay synchronized. */
export const globalWallpaperManager = getGlobalWallpaperManager;
