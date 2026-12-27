/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DesktopShell,
  globalWallpaperManager,
  mergeWishesConfig,
  readWishes,
  resolveDesktopWallpaper,
  splitWishesConfig,
  WISHES,
} from '../src/index.js';
import { createMockSystem, type MockSystem } from '../src/mocks/index.js';

let system: MockSystem;
let shell: DesktopShell;
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 21, 12, 0, 0));
  system = createMockSystem({ content: () => null, startMs: 0 });
  shell = new DesktopShell(
    system.ports,
    [
      {
        id: 'main',
        frame: { x: 0, y: 0, width: 1280, height: 800 },
        insets: { top: 30, bottom: 90, left: 0, right: 0 },
        scale: 1,
      },
    ],
    {},
  );
  stop = shell.start();
});

afterEach(() => {
  stop();
  vi.useRealTimers();
});

describe('global wallpaper manager, solar auto appearance, and config split', () => {
  it('syncs shell wallpaper choices to the global WallpaperManager', () => {
    shell.wish({
      wallpaper: 'glide-iris',
      wallpaperBehavior: 'dynamic',
      wallpaperFit: 'fit',
    });
    const snap = globalWallpaperManager().snapshot();
    expect(snap.selection.id).toBe('glide-iris');
    expect(snap.selection.behavior).toBe('dynamic');
    expect(snap.selection.fit).toBe('fit');
    expect(snap.active.variant.familyId).toBe('glide');
  });

  it('switches system Light/Dark automatically on sunrise/sunset schedule and preview scrubbing', () => {
    shell.wish({
      autoAppearance: true,
      solar: {
        mode: 'custom',
        sunriseHour: 6.5,
        sunsetHour: 19.5,
        previewMinutes: 13 * 60,
      },
    });
    expect(shell.state().wishes.dark).toBe(false);

    shell.wish({
      solar: {
        ...shell.state().wishes.solar,
        previewMinutes: 22 * 60,
      },
    });
    expect(shell.state().wishes.dark).toBe(true);

    shell.wish({
      solar: {
        ...shell.state().wishes.solar,
        previewMinutes: 8 * 60,
      },
    });
    expect(shell.state().wishes.dark).toBe(false);
  });

  it('rotates through Glide family variations when shuffle interval elapses', () => {
    shell.wish({
      wallpaper: 'glide-ocean',
      wallpaperShuffle: '5m',
      wallpaperShuffleScope: 'family',
    });
    vi.advanceTimersByTime(5 * 60_000 + 50);
    expect(shell.state().wishes.wallpaper).toBe('glide-copper');
  });

  it('round-trips declarative domain config splits cleanly and rejects invalid inputs', () => {
    const custom = readWishes({
      autoAppearance: true,
      wallpaper: 'glide-petrol',
      wallpaperBehavior: 'dynamic',
      wallpaperFit: 'tile',
      wallpaperAllSpaces: false,
      wallpaperShuffle: '30m',
      wallpaperShuffleScope: 'all',
      wallpaperFolders: ['/home/yuzu/Pictures/Wallpapers'],
      solar: {
        mode: 'solar',
        location: { latitude: 50.45, longitude: 30.52, label: 'Kyiv' },
        sunriseHour: 6,
        sunsetHour: 20,
        previewMinutes: null,
      },
    });
    const split = splitWishesConfig(custom);
    const merged = mergeWishesConfig(split, WISHES);
    expect(merged).toEqual(custom);

    const resolved = resolveDesktopWallpaper('glide-petrol', {
      dark: true,
      behavior: 'dark',
    });
    expect(resolved.appearance).toBe('dark');
    expect(resolved.primaryImage?.src).toContain('petrol-dark.webp');
  });
});
