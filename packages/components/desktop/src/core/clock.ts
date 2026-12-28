/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  computeSolarState,
  getGlobalWallpaperManager,
  shuffleIntervalMs,
  type WallpaperManager,
} from '@kgx/ui';
import { syncCustomWallpapers } from './wallpapers.js';
import type { Wishes } from './wishes.js';

/** How frequently Dynamic solar wallpapers refresh live time when no preview scrubber is active. */
const DYNAMIC_TICK_MS = 60_000;
/** Floor delay between sunrise/sunset boundary ticks so timers never spin. */
const MIN_TRANSITION_MS = 1_000;

/**
 * Coordinates the global `WallpaperManager`, astronomical sunrise/sunset Auto Appearance,
 * Dynamic solar wallpaper ticking, and optional wallpaper shuffle rotation.
 * Schedules zero timers when all automatic/dynamic features are idle.
 */
export class ShellEnvironmentClock {
  private solarTimer: ReturnType<typeof setTimeout> | undefined;
  private shuffleTimer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private lastShuffleKey = '';
  private lastWishes: Wishes | null = null;
  private lastCustomWallpapers: Wishes['customWallpapers'] | undefined;

  constructor(
    private readonly readWishes: () => Wishes,
    private readonly applyWish: (patch: Partial<Wishes>) => void,
    private readonly manager: WallpaperManager = getGlobalWallpaperManager(),
    private readonly now: () => Date = () => new Date(),
  ) {}

  private envChanged(prev: Wishes | null, next: Wishes): boolean {
    if (prev === null) return true;
    return (
      prev.customWallpapers !== next.customWallpapers ||
      prev.solar !== next.solar ||
      prev.autoAppearance !== next.autoAppearance ||
      prev.dark !== next.dark ||
      prev.wallpaper !== next.wallpaper ||
      prev.wallpaperBehavior !== next.wallpaperBehavior ||
      prev.wallpaperFit !== next.wallpaperFit ||
      prev.wallpaperAllSpaces !== next.wallpaperAllSpaces ||
      prev.wallpaperShuffle !== next.wallpaperShuffle ||
      prev.wallpaperShuffleScope !== next.wallpaperShuffleScope ||
      prev.wallpaperFolders !== next.wallpaperFolders
    );
  }

  /** Pushes current shell wishes into the global `WallpaperManager` immediately. */
  sync(forceTime = false): void {
    const wishes = this.readWishes();
    const changed = this.envChanged(this.lastWishes, wishes);
    if (!forceTime && !changed) return;
    this.lastWishes = wishes;
    if (this.lastCustomWallpapers !== wishes.customWallpapers) {
      this.lastCustomWallpapers = wishes.customWallpapers;
      syncCustomWallpapers(wishes.customWallpapers, this.manager.registry);
    }
    const current = this.now();
    if (
      forceTime ||
      wishes.wallpaperBehavior === 'dynamic' ||
      wishes.autoAppearance ||
      this.lastCustomWallpapers === undefined
    ) {
      this.manager.setNow(current);
    }
    this.manager.setSolarSchedule(wishes.solar);
    this.manager.setAppearanceMode(wishes.autoAppearance ? 'auto' : wishes.dark ? 'dark' : 'light');
    this.manager.setSelection({
      id: wishes.wallpaper,
      behavior: wishes.wallpaperBehavior,
      fit: wishes.wallpaperFit,
      allSpaces: wishes.wallpaperAllSpaces,
      shuffle: wishes.wallpaperShuffle,
      shuffleScope: wishes.wallpaperShuffleScope,
      folders: wishes.wallpaperFolders,
    });
    if (this.running) {
      this.reconcileAppearance(current, wishes);
      this.scheduleSolar(current, wishes);
      this.scheduleShuffle(wishes);
    }
  }

  start(): () => void {
    this.running = true;
    this.sync(true);
    return () => {
      this.running = false;
      this.clearTimers();
    };
  }

  private clearTimers(): void {
    if (this.solarTimer !== undefined) {
      clearTimeout(this.solarTimer);
      this.solarTimer = undefined;
    }
    if (this.shuffleTimer !== undefined) {
      clearTimeout(this.shuffleTimer);
      this.shuffleTimer = undefined;
    }
    this.lastShuffleKey = '';
  }

  private reconcileAppearance(current: Date, wishes: Wishes): void {
    if (!wishes.autoAppearance) return;
    const solar = computeSolarState(current, wishes.solar);
    if (solar.isDark !== wishes.dark) {
      this.applyWish({ dark: solar.isDark });
    }
  }

  private scheduleSolar(current: Date, wishes: Wishes): void {
    if (this.solarTimer !== undefined) {
      clearTimeout(this.solarTimer);
      this.solarTimer = undefined;
    }
    const previewActive =
      typeof wishes.solar.previewMinutes === 'number' &&
      Number.isFinite(wishes.solar.previewMinutes);
    if (previewActive) return;

    const needsDynamic = wishes.wallpaperBehavior === 'dynamic';
    const needsAuto = wishes.autoAppearance;
    if (!needsDynamic && !needsAuto) return;

    let delay = DYNAMIC_TICK_MS;
    if (!needsDynamic && needsAuto) {
      const solar = computeSolarState(current, wishes.solar);
      delay = Math.max(
        MIN_TRANSITION_MS,
        solar.nextTransitionAt.getTime() - current.getTime() + 500,
      );
      // Cap at 1 hour so system sleep/timezone changes are picked up promptly.
      delay = Math.min(delay, 3_600_000);
    }
    this.solarTimer = setTimeout(() => {
      this.solarTimer = undefined;
      if (!this.running) return;
      this.sync(true);
    }, delay);
  }

  private scheduleShuffle(wishes: Wishes): void {
    const ms = shuffleIntervalMs(wishes.wallpaperShuffle);
    const key = `${wishes.wallpaperShuffle}:${wishes.wallpaperShuffleScope}`;
    if (ms === null) {
      if (this.shuffleTimer !== undefined) {
        clearTimeout(this.shuffleTimer);
        this.shuffleTimer = undefined;
      }
      this.lastShuffleKey = '';
      return;
    }
    if (this.shuffleTimer !== undefined && this.lastShuffleKey === key) return;
    if (this.shuffleTimer !== undefined) clearTimeout(this.shuffleTimer);
    this.lastShuffleKey = key;
    this.shuffleTimer = setTimeout(() => {
      this.shuffleTimer = undefined;
      this.lastShuffleKey = '';
      if (!this.running) return;
      const latest = this.readWishes();
      const next = this.manager.registry.nextInShuffle(
        latest.wallpaper,
        latest.wallpaperShuffleScope,
      );
      if (next && next.id !== latest.wallpaper) {
        this.applyWish({ wallpaper: next.id });
      } else {
        this.scheduleShuffle(latest);
      }
    }, ms);
  }
}
