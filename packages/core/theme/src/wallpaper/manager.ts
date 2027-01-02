/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { computeSolarState, DEFAULT_SOLAR_SCHEDULE, resolveAppearanceMode } from './solar.js';
import { resolveWallpaper, rgbLuminance } from './resolve.js';
import type {
  AppearanceMode,
  ResolvedWallpaper,
  SolarSchedule,
  SolarState,
  WallpaperCategory,
  WallpaperFamily,
  WallpaperPackManifest,
  WallpaperRgb,
  WallpaperSelection,
  WallpaperShuffleInterval,
  WallpaperVariant,
} from './types.js';

export const DEFAULT_WALLPAPER_SELECTION: WallpaperSelection = {
  id: 'dawn',
  behavior: 'automatic',
  fit: 'fill',
  allSpaces: true,
  shuffle: 'off',
  shuffleScope: 'family',
  folders: [],
};

const SHUFFLE_MS: Readonly<Record<WallpaperShuffleInterval, number | null>> = {
  off: null,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '30m': 30 * 60_000,
  '1h': 60 * 60_000,
  day: 24 * 60 * 60_000,
};

export const shuffleIntervalMs = (interval: WallpaperShuffleInterval): number | null =>
  SHUFFLE_MS[interval];

/** Parses a portable `wallpaper.json` pack manifest into a `WallpaperFamily`. */
export function familyFromPackManifest(
  manifest: WallpaperPackManifest,
  resolveAsset: (relativeFile: string) => string,
  origin: 'builtin' | 'system' | 'user' = 'system',
): WallpaperFamily {
  const category = manifest.category ?? 'collections';
  const variants: WallpaperVariant[] = manifest.variants.map((entry) => ({
    id: entry.id,
    familyId: manifest.id,
    name: entry.name,
    fullName: entry.fullName ?? `${manifest.name} · ${entry.name}`,
    category,
    kind: 'image',
    ...(entry.swatch ? { swatch: entry.swatch } : {}),
    supportsDynamic: entry.supportsDynamic ?? true,
    light: {
      src: resolveAsset(entry.light.file),
      ...(entry.light.thumb ? { thumb: resolveAsset(entry.light.thumb) } : {}),
      fallback: entry.light.fallback,
    },
    dark: {
      src: resolveAsset(entry.dark.file),
      ...(entry.dark.thumb ? { thumb: resolveAsset(entry.dark.thumb) } : {}),
      fallback: entry.dark.fallback,
    },
    tint: entry.tint,
    ...(entry.topLuminance ? { topLuminance: entry.topLuminance } : {}),
    origin,
  }));
  return {
    id: manifest.id,
    name: manifest.name,
    ...(manifest.subtitle ? { subtitle: manifest.subtitle } : {}),
    category,
    defaultVariantId: manifest.defaultVariant ?? variants[0]?.id ?? manifest.id,
    variants,
  };
}

/** Creates a custom single-image wallpaper variant (from a user photo on Linux or browser). */
export function createCustomImageVariant(options: {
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
  readonly origin?: 'system' | 'user';
  readonly familyId?: string;
}): WallpaperVariant {
  const lightTint: WallpaperRgb = options.tint ?? [122, 148, 188];
  const darkTint: WallpaperRgb = options.darkTint ?? [
    Math.round(lightTint[0] * 0.45),
    Math.round(lightTint[1] * 0.45),
    Math.round(lightTint[2] * 0.5),
  ];
  const lightFallback = {
    angle: 155,
    stops: [lightTint, darkTint] as readonly WallpaperRgb[],
  };
  const darkFallback = {
    angle: 155,
    stops: [darkTint, [18, 20, 28] as WallpaperRgb] as readonly WallpaperRgb[],
  };
  // Default unknown custom images conservatively dark so white menu bar text stays legible
  // until the host samples the real top band luminance of the image.
  const lum = options.topLuminance ?? (options.tint ? rgbLuminance(options.tint) : 64);
  const darkSrc = options.darkSrc ?? options.src;
  const darkThumb = options.darkThumb ?? options.thumb;
  return {
    id: options.id,
    familyId:
      options.familyId ?? (options.origin === 'system' ? 'system-pictures' : 'custom-photos'),
    name: options.name,
    category: options.origin === 'system' ? 'pictures' : 'custom',
    kind: 'image',
    supportsDynamic: darkSrc !== options.src,
    light: {
      src: options.src,
      ...(options.thumb ? { thumb: options.thumb } : {}),
      fallback: lightFallback,
    },
    dark: {
      src: darkSrc,
      ...(darkThumb ? { thumb: darkThumb } : {}),
      fallback: darkFallback,
    },
    tint: { light: lightTint, dark: darkTint },
    topLuminance: { light: lum, dark: options.darkSrc ? Math.min(lum, 60) : lum },
    origin: options.origin ?? 'user',
    ...(options.diskPath ? { diskPath: options.diskPath } : {}),
  };
}

/**
 * Global, renderer-neutral registry of wallpaper families and variants.
 * Mirrors `@kgx/styles` and `@kgx/ir`'s `ShaderRegistry`: built-ins, system Linux packs
 * (`/usr/share/yuzuos/wallpapers`), and user photos (`~/.local/share/yuzuos/wallpapers`)
 * all register into one consistent catalog.
 */
export class WallpaperRegistry {
  private readonly families = new Map<string, WallpaperFamily>();
  private readonly variants = new Map<string, WallpaperVariant>();
  private readonly listeners = new Set<() => void>();
  private rev = 0;

  constructor(initial: readonly WallpaperFamily[] = []) {
    for (const family of initial) this.setFamily(family);
  }

  get version(): number {
    return this.rev;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private emit(): void {
    this.rev += 1;
    for (const listener of this.listeners) listener();
  }

  private setFamily(family: WallpaperFamily): void {
    const existing = this.families.get(family.id);
    if (existing) {
      for (const old of existing.variants) this.variants.delete(old.id);
    }
    this.families.set(family.id, family);
    for (const variant of family.variants) {
      this.variants.set(variant.id, variant);
    }
  }

  registerFamily(family: WallpaperFamily): this {
    this.setFamily(family);
    this.emit();
    return this;
  }

  registerVariant(
    variant: WallpaperVariant,
    familyMeta?: { readonly name: string; readonly subtitle?: string },
  ): this {
    const existing = this.families.get(variant.familyId);
    if (existing) {
      const nextVariants = [...existing.variants.filter((item) => item.id !== variant.id), variant];
      this.families.set(variant.familyId, { ...existing, variants: nextVariants });
    } else {
      this.families.set(variant.familyId, {
        id: variant.familyId,
        name: familyMeta?.name ?? (variant.category === 'custom' ? 'Your Photos' : variant.name),
        ...(familyMeta?.subtitle ? { subtitle: familyMeta.subtitle } : {}),
        category: variant.category,
        defaultVariantId: variant.id,
        variants: [variant],
      });
    }
    this.variants.set(variant.id, variant);
    this.emit();
    return this;
  }

  removeVariant(id: string): boolean {
    const variant = this.variants.get(id);
    if (!variant) return false;
    this.variants.delete(id);
    const family = this.families.get(variant.familyId);
    if (family) {
      const remaining = family.variants.filter((item) => item.id !== id);
      if (remaining.length === 0) {
        this.families.delete(family.id);
      } else {
        this.families.set(family.id, {
          ...family,
          defaultVariantId:
            family.defaultVariantId === id
              ? (remaining[0]?.id ?? family.defaultVariantId)
              : family.defaultVariantId,
          variants: remaining,
        });
      }
    }
    this.emit();
    return true;
  }

  has(id: string): boolean {
    return this.variants.has(id);
  }

  get(id: string): WallpaperVariant | undefined {
    return this.variants.get(id);
  }

  getFamily(id: string): WallpaperFamily | undefined {
    return this.families.get(id);
  }

  listFamilies(category?: WallpaperCategory): readonly WallpaperFamily[] {
    const all = Array.from(this.families.values());
    return category ? all.filter((family) => family.category === category) : all;
  }

  listVariants(category?: WallpaperCategory): readonly WallpaperVariant[] {
    const all = Array.from(this.variants.values());
    return category ? all.filter((variant) => variant.category === category) : all;
  }

  /** Picks the next variant in the requested shuffle scope. */
  nextInShuffle(
    currentId: string,
    scope: WallpaperSelection['shuffleScope'],
  ): WallpaperVariant | undefined {
    const current = this.variants.get(currentId);
    let pool: readonly WallpaperVariant[];
    if (scope === 'family' && current) {
      const fam = this.families.get(current.familyId);
      pool = fam && fam.variants.length > 1 ? fam.variants : this.listVariants(current.category);
    } else if (scope === 'category' && current) {
      pool = this.listVariants(current.category);
    } else {
      pool = this.listVariants();
    }
    if (pool.length === 0) return undefined;
    const idx = pool.findIndex((item) => item.id === currentId);
    return pool[(idx + 1 + pool.length) % pool.length];
  }
}

export interface WallpaperManagerSnapshot {
  readonly selection: WallpaperSelection;
  readonly appearanceMode: AppearanceMode;
  readonly resolvedAppearance: 'light' | 'dark';
  readonly solarSchedule: SolarSchedule;
  readonly solar: SolarState;
  readonly active: ResolvedWallpaper;
  readonly registryVersion: number;
}

/**
 * Reactive global wallpaper + solar-appearance coordinator.
 * Consumed directly by `KgxUiProvider` / `WallpaperProvider` and `@kgx/desktop` so wallpapers
 * are managed globally across all surfaces, just like themes and styles.
 */
export class WallpaperManager {
  readonly registry: WallpaperRegistry;
  private selection: WallpaperSelection;
  private appearanceMode: AppearanceMode;
  private solarSchedule: SolarSchedule;
  private clock: Date;
  private cached: WallpaperManagerSnapshot | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly stopRegistry: () => void;

  constructor(options: {
    readonly registry: WallpaperRegistry;
    readonly selection?: Partial<WallpaperSelection>;
    readonly appearanceMode?: AppearanceMode;
    readonly solarSchedule?: Partial<SolarSchedule>;
    readonly now?: Date;
  }) {
    this.registry = options.registry;
    this.selection = { ...DEFAULT_WALLPAPER_SELECTION, ...options.selection };
    this.appearanceMode = options.appearanceMode ?? 'light';
    this.solarSchedule = { ...DEFAULT_SOLAR_SCHEDULE, ...options.solarSchedule };
    this.clock = options.now ?? new Date();
    this.stopRegistry = this.registry.subscribe(() => this.invalidate());
  }

  dispose(): void {
    this.stopRegistry();
    this.listeners.clear();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private invalidate(): void {
    this.cached = null;
    for (const listener of this.listeners) listener();
  }

  snapshot = (): WallpaperManagerSnapshot => {
    if (this.cached) return this.cached;
    const solar = computeSolarState(this.clock, this.solarSchedule);
    const resolvedAppearance = resolveAppearanceMode(this.appearanceMode, solar);
    const active = this.resolve(this.selection.id, solar, resolvedAppearance === 'dark');
    this.cached = {
      selection: this.selection,
      appearanceMode: this.appearanceMode,
      resolvedAppearance,
      solarSchedule: this.solarSchedule,
      solar,
      active,
      registryVersion: this.registry.version,
    };
    return this.cached;
  };

  /** Resolves a specific wallpaper ID (or the active selection) against current solar/appearance state. */
  resolve(
    overrideId?: string,
    solarOverride?: SolarState,
    systemDarkOverride?: boolean,
  ): ResolvedWallpaper {
    const solar = solarOverride ?? computeSolarState(this.clock, this.solarSchedule);
    const systemDark =
      systemDarkOverride ?? resolveAppearanceMode(this.appearanceMode, solar) === 'dark';
    const wanted = overrideId ?? this.selection.id;
    const variant =
      this.registry.get(wanted) ??
      this.registry.get(this.selection.id) ??
      this.registry.listVariants()[0];
    if (!variant) {
      throw new Error('WallpaperRegistry has no registered wallpapers.');
    }
    return resolveWallpaper({
      variant,
      family: this.registry.getFamily(variant.familyId),
      systemDark,
      behavior: this.selection.behavior,
      fit: this.selection.fit,
      solar,
    });
  }

  setSelection(patch: Partial<WallpaperSelection>): void {
    const prev = this.selection;
    let changed = false;
    for (const key of Object.keys(patch) as (keyof WallpaperSelection)[]) {
      const nextVal = patch[key];
      const prevVal = prev[key];
      if (Array.isArray(nextVal) && Array.isArray(prevVal)) {
        if (nextVal.length !== prevVal.length || nextVal.some((v, i) => v !== prevVal[i])) {
          changed = true;
          break;
        }
      } else if (!Object.is(prevVal, nextVal)) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.selection = { ...prev, ...patch };
    this.invalidate();
  }

  setAppearanceMode(mode: AppearanceMode): void {
    if (this.appearanceMode === mode) return;
    this.appearanceMode = mode;
    this.invalidate();
  }

  setSolarSchedule(patch: Partial<SolarSchedule>): void {
    const prev = this.solarSchedule;
    let changed = false;
    for (const key of Object.keys(patch) as (keyof SolarSchedule)[]) {
      if (!Object.is(prev[key], patch[key])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.solarSchedule = { ...prev, ...patch };
    this.invalidate();
  }

  setNow(now: Date): void {
    if (this.clock.getTime() === now.getTime()) return;
    this.clock = now;
    this.invalidate();
  }

  shuffleNext(): WallpaperVariant | undefined {
    const next = this.registry.nextInShuffle(this.selection.id, this.selection.shuffleScope);
    if (!next) return undefined;
    this.setSelection({ id: next.id });
    return next;
  }
}
