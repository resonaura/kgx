/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import {
  globalWallpaperManager,
  type CustomWallpaperRecord,
  type SettingsPort,
} from '@kgx/desktop';
import {
  createCustomImageVariant,
  familyFromPackManifest,
  type WallpaperPackManifest,
  type WallpaperRegistry,
} from '@kgx/ui';
import type { Env } from '@kgx/yuzu-registry/node';
import { userWallpaperFolder, wallpaperFolders } from '../../apps/folders.js';

const IMAGE_EXT = /\.(webp|png|jpe?g|avif)$/i;

function isPackManifest(value: unknown): value is WallpaperPackManifest {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    record.schemaVersion === 1 &&
    typeof record.id === 'string' &&
    typeof record.name === 'string' &&
    Array.isArray(record.variants)
  );
}

function humanName(file: string): string {
  return basename(file, extname(file))
    .replaceAll(/[-_]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** Ensures a pack-relative asset path stays safely inside `packDir` (no path traversal). */
function safePackAsset(packDir: string, relativeFile: string): string {
  const root = resolve(packDir);
  const full = resolve(root, relativeFile);
  if (!full.startsWith(`${root}/`) && full !== root) {
    throw new Error(`Wallpaper asset escapes pack directory: ${relativeFile}`);
  }
  return full;
}

export interface DiscoverWallpapersOptions {
  readonly env: Env;
  /** Bundled YuzuOS wallpapers directory (e.g. `share/yuzuos/wallpapers`). */
  readonly bundled?: string;
  readonly pictures?: string;
  readonly extra?: readonly string[];
  readonly registry?: WallpaperRegistry;
  readonly report?: (message: string) => void;
}

/**
 * Scans Linux XDG wallpaper directories for:
 * 1. Structured multi-variant packs (`<dir>/<pack>/wallpaper.json`, e.g. Glide v2)
 * 2. Loose desktop images (`.webp`, `.png`, `.jpg`, `.jpeg`, `.avif`) in system & user folders.
 * Registers everything into the global `WallpaperRegistry` with canonical Linux disk paths.
 */
export function discoverDiskWallpapers(options: DiscoverWallpapersOptions): readonly string[] {
  const {
    env,
    bundled,
    pictures,
    extra,
    registry = globalWallpaperManager().registry,
    report,
  } = options;
  const dirs = wallpaperFolders(env, { bundled, pictures, extra });
  const userRoot = resolve(userWallpaperFolder(env));
  const homeDir = resolve(env.HOME ?? '/');

  // Scan lowest-precedence system folders first so user overrides win cleanly.
  for (const dir of dirs.toReversed()) {
    if (!existsSync(dir)) continue;
    const isUserDir =
      resolve(dir).startsWith(userRoot) || (homeDir !== '/' && resolve(dir).startsWith(homeDir));
    const origin = isUserDir ? 'user' : 'system';

    let entries: readonly string[];
    try {
      entries = readdirSync(dir);
    } catch (error) {
      report?.(`Wallpaper folder ${dir}: ${String(error)}`);
      continue;
    }

    for (const name of entries) {
      if (name.startsWith('.')) continue;
      const full = join(dir, name);
      let stat;
      try {
        stat = statSync(full);
      } catch {
        continue;
      }

      if (stat.isDirectory()) {
        const manifestFile = join(full, 'wallpaper.json');
        if (!existsSync(manifestFile)) continue;
        try {
          const parsed: unknown = JSON.parse(readFileSync(manifestFile, 'utf8'));
          if (!isPackManifest(parsed)) continue;
          const family = familyFromPackManifest(parsed, (rel) => safePackAsset(full, rel), origin);
          registry.registerFamily(family);
        } catch (error) {
          report?.(`Wallpaper pack ${manifestFile}: ${String(error)}`);
        }
      } else if (stat.isFile() && IMAGE_EXT.test(name)) {
        const slug = `${origin}-${basename(dir)}-${basename(name, extname(name))}`
          .toLowerCase()
          .replaceAll(/[^a-z0-9]+/g, '-');
        registry.registerVariant(
          createCustomImageVariant({
            id: slug,
            name: humanName(name),
            src: full,
            diskPath: full,
            origin,
            familyId: origin === 'user' ? 'custom-photos' : 'system-pictures',
          }),
          origin === 'user'
            ? { name: 'Your Photos', subtitle: 'Custom images and folders' }
            : { name: 'System Pictures', subtitle: 'Discovered from /usr/share/backgrounds' },
        );
      }
    }
  }

  return dirs;
}

/**
 * Copies a user-chosen photo into `~/.local/share/yuzuos/wallpapers/user/` and returns a
 * serializable `CustomWallpaperRecord` referencing its permanent Linux path.
 */
export function importDiskWallpaper(sourcePath: string, env: Env): CustomWallpaperRecord {
  const destDir = join(userWallpaperFolder(env), 'user');
  mkdirSync(destDir, { recursive: true, mode: 0o700 });
  const ext = extname(sourcePath).toLowerCase() || '.png';
  const safeBase = basename(sourcePath, ext).replaceAll(/[^a-zA-Z0-9._-]+/g, '-') || 'wallpaper';
  const id = `user-${Date.now().toString(36)}-${safeBase.slice(0, 32).toLowerCase()}`;
  const destPath = join(destDir, `${id}${ext}`);
  copyFileSync(sourcePath, destPath);
  return {
    id,
    name: humanName(sourcePath),
    src: destPath,
    diskPath: destPath,
  };
}

/** Finds the wallpapers of the computer, and those of the folders that the person adds. */
export function keepWallpapers(options: Omit<DiscoverWallpapersOptions, 'extra'>) {
  discoverDiskWallpapers(options);
  return (settings: SettingsPort): (() => void) => {
    let seen: readonly string[] = [];
    const look = (): void => {
      const next = settings.state().wishes.wallpaperFolders;
      if (next === seen || (seen.length === 0 && next.length === 0)) return;
      seen = next;
      discoverDiskWallpapers({ ...options, extra: next });
    };
    look();
    return settings.subscribe(look);
  };
}
