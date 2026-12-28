/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createGlideFamily } from './glide.js';
import { WallpaperManager, WallpaperRegistry } from './manager.js';
import { createPacificFamily } from './pacific.js';
import { COLOR_VARIANTS, DYNAMIC_VARIANTS, GRADIENT_VARIANTS } from './solar-catalog.js';
import type { WallpaperFamily } from './types.js';

export { createGlideFamily, GLIDE_PACK_MANIFEST, resolveWebAssetUrl } from './glide.js';
export { createPacificFamily, PACIFIC_PACK_MANIFEST } from './pacific.js';

export interface BuiltinWallpaperOptions {
  /** Custom asset URI/path resolver for the Glide v2 pack (e.g. Linux `/usr/share/yuzuos/wallpapers/glide`). */
  readonly resolveGlideAsset?: (relativeFile: string) => string;
  /** Custom asset URI/path resolver for the Pacific Northwest photo pack. */
  readonly resolvePacificAsset?: (relativeFile: string) => string;
}

/** Creates the canonical built-in wallpaper families (Glide, Dynamic Desktop, Gradients, Pictures, Colors). */
export function createBuiltinWallpaperFamilies(
  options: BuiltinWallpaperOptions = {},
): readonly WallpaperFamily[] {
  return [
    createGlideFamily(options.resolveGlideAsset),
    createPacificFamily(options.resolvePacificAsset),
    {
      id: 'solar-desktop',
      name: 'Dynamic Desktop',
      subtitle: 'Shifts smoothly from sunrise to midnight',
      category: 'dynamic',
      defaultVariantId: 'dawn',
      variants: DYNAMIC_VARIANTS,
    },
    {
      id: 'studio-gradients',
      name: 'Gradients',
      subtitle: 'Adaptive light & dark tones',
      category: 'gradients',
      defaultVariantId: 'stone',
      variants: GRADIENT_VARIANTS,
    },
    {
      id: 'colors',
      name: 'Colors',
      subtitle: 'Minimal solid backdrops',
      category: 'colors',
      defaultVariantId: 'solid-cobalt',
      variants: COLOR_VARIANTS,
    },
  ];
}

export function createBuiltinWallpaperRegistry(
  options: BuiltinWallpaperOptions = {},
): WallpaperRegistry {
  return new WallpaperRegistry(createBuiltinWallpaperFamilies(options));
}

let globalRegistry: WallpaperRegistry | undefined;
let globalManager: WallpaperManager | undefined;

/**
 * Shared global `WallpaperRegistry` (analogous to global theme/style registries), allowing
 * Linux system scanners, Studio hosts, and apps (Viewer, Files, Settings) to share one catalog.
 */
export function getGlobalWallpaperRegistry(): WallpaperRegistry {
  globalRegistry ??= createBuiltinWallpaperRegistry();
  return globalRegistry;
}

/** Shared global `WallpaperManager` coordinating active wallpaper, behavior, and solar appearance. */
export function getGlobalWallpaperManager(): WallpaperManager {
  globalManager ??= new WallpaperManager({ registry: getGlobalWallpaperRegistry() });
  return globalManager;
}
