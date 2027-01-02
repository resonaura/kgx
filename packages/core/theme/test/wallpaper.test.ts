/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  computeSolarState,
  createBuiltinWallpaperRegistry,
  createCustomImageVariant,
  formatSolarMinutes,
  GLIDE_PACK_MANIFEST,
  PACIFIC_PACK_MANIFEST,
  resolveAppearanceMode,
  resolveWallpaper,
  WallpaperManager,
} from '../src/index.js';

describe('solar astronomy and appearance scheduling', () => {
  it('computes daylight at noon and night at midnight for solar mode', () => {
    const location = { latitude: 50.45, longitude: 30.52, label: 'Kyiv' };
    const summer = new Date(2026, 5, 21, 12, 0, 0);
    const noon = computeSolarState(summer, {
      mode: 'solar',
      location,
      sunriseHour: 7,
      sunsetHour: 19,
      previewMinutes: 12 * 60,
    });
    const midnight = computeSolarState(summer, {
      mode: 'solar',
      location,
      sunriseHour: 7,
      sunsetHour: 19,
      previewMinutes: 0,
    });
    expect(noon.isDark).toBe(false);
    expect(noon.daylight).toBeGreaterThan(0.95);
    expect(resolveAppearanceMode('auto', noon)).toBe('light');
    expect(midnight.isDark).toBe(true);
    expect(midnight.daylight).toBeLessThan(0.05);
    expect(resolveAppearanceMode('auto', midnight)).toBe('dark');
    expect(resolveAppearanceMode('light', midnight)).toBe('light');
    expect(resolveAppearanceMode('dark', noon)).toBe('dark');
  });

  it('supports custom sunrise/sunset schedules and peaks warmth near sunset', () => {
    const day = new Date(2026, 9, 10, 12, 0, 0);
    const base = { mode: 'custom' as const, sunriseHour: 6.5, sunsetHour: 19.5 };
    const sunset = computeSolarState(day, { ...base, previewMinutes: 19.5 * 60 });
    const midday = computeSolarState(day, { ...base, previewMinutes: 13 * 60 });
    expect(formatSolarMinutes(sunset.sunriseMinutes)).toBe('06:30');
    expect(formatSolarMinutes(sunset.sunsetMinutes)).toBe('19:30');
    expect(sunset.warmth).toBeGreaterThan(0.9);
    expect(midday.warmth).toBeLessThan(0.1);
    expect(sunset.isDark).toBe(true);
    expect(midday.isDark).toBe(false);
  });
});

describe('global wallpaper registry and manager', () => {
  it('groups Glide v2 color variations under one family with Light, Dark and Dynamic resolution', () => {
    const registry = createBuiltinWallpaperRegistry({
      resolveGlideAsset: (file) => `/usr/share/yuzuos/wallpapers/glide/${file}`,
    });
    const glide = registry.getFamily('glide');
    expect(glide?.variants.length).toBe(GLIDE_PACK_MANIFEST.variants.length);
    expect(glide?.variants.map((v) => v.name)).toEqual([
      'Ocean',
      'Copper',
      'Forest',
      'Iris',
      'Petrol',
      'Slate',
      'Graphite',
    ]);

    const ocean = registry.get('glide-ocean');
    expect(ocean).toBeDefined();
    if (!ocean) return;

    const twilightSolar = computeSolarState(new Date(2026, 8, 22, 18, 30, 0), {
      mode: 'custom',
      sunriseHour: 6.5,
      sunsetHour: 18.5,
      previewMinutes: 18.4 * 60,
    });

    const autoLight = resolveWallpaper({
      variant: ocean,
      family: glide,
      systemDark: false,
      behavior: 'automatic',
      fit: 'fill',
      solar: twilightSolar,
    });
    expect(autoLight.primaryImage?.src).toContain('ocean-light.png');
    expect(autoLight.topTone).toBe('light');

    const autoDark = resolveWallpaper({
      variant: ocean,
      family: glide,
      systemDark: true,
      behavior: 'automatic',
      fit: 'fill',
      solar: twilightSolar,
    });
    expect(autoDark.primaryImage?.src).toContain('ocean-dark.png');
    expect(autoDark.topTone).toBe('dark');

    const dynamicTwilight = resolveWallpaper({
      variant: ocean,
      family: glide,
      systemDark: false,
      behavior: 'dynamic',
      fit: 'fill',
      solar: twilightSolar,
    });
    expect(dynamicTwilight.primaryImage?.src).toContain('ocean-light.png');
    expect(dynamicTwilight.secondaryImage).toBeUndefined();
    expect(dynamicTwilight.solarOverlay).toBeUndefined();

    const dynamicNight = resolveWallpaper({
      variant: ocean,
      family: glide,
      systemDark: false,
      behavior: 'dynamic',
      fit: 'fill',
      solar: computeSolarState(new Date(2026, 8, 22, 18, 45, 0), {
        mode: 'custom',
        sunriseHour: 6.5,
        sunsetHour: 18.5,
        previewMinutes: 18.75 * 60,
      }),
    });
    expect(dynamicNight.primaryImage?.src).toContain('ocean-dark.png');
    expect(dynamicNight.secondaryImage).toBeUndefined();
    expect(dynamicNight.solarOverlay).toBeUndefined();
  });

  it('registers custom user photos and shuffles across a wallpaper family', () => {
    const registry = createBuiltinWallpaperRegistry();
    const manager = new WallpaperManager({
      registry,
      selection: { id: 'glide-ocean', shuffleScope: 'family' },
    });
    const custom = createCustomImageVariant({
      id: 'user-alpine',
      name: 'Alpine Ridge',
      src: '/home/user/Pictures/Wallpapers/alpine.jpg',
      diskPath: '/home/user/Pictures/Wallpapers/alpine.jpg',
    });
    registry.registerVariant(custom);
    expect(registry.get('user-alpine')?.category).toBe('custom');

    const next = manager.shuffleNext();
    expect(next?.id).toBe('glide-copper');
    expect(manager.snapshot().selection.id).toBe('glide-copper');
    expect(registry.removeVariant('user-alpine')).toBe(true);
    expect(registry.has('user-alpine')).toBe(false);
    manager.dispose();
  });

  it('registers the Pacific Northwest photo pack as full-resolution originals without webp', () => {
    const registry = createBuiltinWallpaperRegistry({
      resolvePacificAsset: (file) => `/wallpapers/pacific/${file}`,
    });
    const pacific = registry.getFamily('pacific-northwest');
    expect(pacific?.category).toBe('pictures');
    expect(pacific?.variants.length).toBe(PACIFIC_PACK_MANIFEST.variants.length);
    expect(pacific?.variants.length).toBe(10);
    for (const variant of pacific?.variants ?? []) {
      expect(variant.kind).toBe('image');
      expect(variant.supportsDynamic).toBe(false);
      if ('src' in variant.light) {
        expect(variant.light.src).toMatch(/\.jpg$/);
        expect(variant.light.thumb).toMatch(/\.png$/);
      }
    }
    const glide = registry.getFamily('glide');
    for (const variant of glide?.variants ?? []) {
      if ('src' in variant.light && 'src' in variant.dark) {
        expect(variant.light.src).toMatch(/\.png$/);
        expect(variant.dark.src).toMatch(/\.png$/);
        expect(variant.light.thumb).toMatch(/\.png$/);
        expect(variant.dark.thumb).toMatch(/\.png$/);
      }
    }
  });
});
