/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WISHES } from '@kgx/desktop';
import { createBuiltinWallpaperRegistry } from '@kgx/ui';
import { configDomainFile, sessionFile, stateFile, wallpaperFolders } from '../src/apps/folders.js';
import { openLayeredConfigStore } from '../src/services/system/config.js';
import { discoverDiskWallpapers, importDiskWallpaper } from '../src/services/system/wallpapers.js';

let root: string;
let env: Record<string, string>;
const report = vi.fn();

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'yuzuos-fs-'));
  env = {
    HOME: join(root, 'home'),
    XDG_CONFIG_HOME: join(root, 'home/.config'),
    XDG_CONFIG_DIRS: join(root, 'etc/xdg'),
    XDG_STATE_HOME: join(root, 'home/.local/state'),
    XDG_DATA_HOME: join(root, 'home/.local/share'),
    XDG_DATA_DIRS: join(root, 'usr/share'),
    XDG_CACHE_HOME: join(root, 'home/.cache'),
  };
  mkdirSync(env.HOME, { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  vi.clearAllMocks();
});

describe('Linux XDG layered system configuration', () => {
  it('splits saved wishes into appearance, wallpaper, desktop configs and separate session state', () => {
    const store = openLayeredConfigStore(env, report);
    expect(store.load()).toBeNull();

    const payload = JSON.stringify({
      desktop: '{"screens":[]}',
      wishes: {
        ...WISHES,
        dark: true,
        autoAppearance: true,
        wallpaper: 'glide-copper',
        wallpaperBehavior: 'dynamic',
        wallpaperFit: 'fit',
        wallpaperAllSpaces: false,
      },
    });
    store.save(payload);

    expect(existsSync(configDomainFile(env, 'appearance'))).toBe(true);
    expect(existsSync(configDomainFile(env, 'wallpaper'))).toBe(true);
    expect(existsSync(configDomainFile(env, 'desktop'))).toBe(true);
    expect(existsSync(sessionFile(env))).toBe(true);

    const appearance = JSON.parse(readFileSync(configDomainFile(env, 'appearance'), 'utf8'));
    const wallpaper = JSON.parse(readFileSync(configDomainFile(env, 'wallpaper'), 'utf8'));
    expect(appearance.autoAppearance).toBe(true);
    expect(appearance.dark).toBe(true);
    expect(wallpaper.wallpaper).toBe('glide-copper');
    expect(wallpaper.wallpaperBehavior).toBe('dynamic');
    expect(wallpaper.wallpaperFit).toBe('fit');
    expect(wallpaper.wallpaperAllSpaces).toBe(false);

    const loaded = store.load();
    expect(loaded).not.toBeNull();
    const parsed = JSON.parse(loaded!);
    expect(parsed.desktop).toBe('{"screens":[]}');
    expect(parsed.wishes.wallpaper).toBe('glide-copper');
    expect(parsed.wishes.autoAppearance).toBe(true);
    expect(report).not.toHaveBeenCalled();
  });

  it('layers /etc/xdg/yuzuos system defaults beneath ~/.config/yuzuos user overrides', () => {
    mkdirSync(join(root, 'etc/xdg/yuzuos'), { recursive: true });
    mkdirSync(join(root, 'home/.config/yuzuos'), { recursive: true });
    mkdirSync(join(root, 'home/.local/state/yuzuos'), { recursive: true });

    writeFileSync(
      join(root, 'etc/xdg/yuzuos/wallpaper.json'),
      JSON.stringify({ wallpaper: 'glide-forest', wallpaperBehavior: 'dynamic' }),
    );
    writeFileSync(
      join(root, 'etc/xdg/yuzuos/appearance.json'),
      JSON.stringify({ dark: true, accent: 'Green' }),
    );
    writeFileSync(
      join(root, 'home/.config/yuzuos/appearance.json'),
      JSON.stringify({ accent: 'Purple' }),
    );
    writeFileSync(sessionFile(env), JSON.stringify({ schemaVersion: 1, desktop: '{"spaces":1}' }));

    const store = openLayeredConfigStore(env, report);
    const loaded = JSON.parse(store.load()!);
    expect(loaded.wishes.wallpaper).toBe('glide-forest');
    expect(loaded.wishes.wallpaperBehavior).toBe('dynamic');
    expect(loaded.wishes.dark).toBe(true);
    expect(loaded.wishes.accent).toBe('Purple');
  });

  it('migrates legacy XDG_STATE_HOME/yuzuos/desktop.json seamlessly on first load', () => {
    mkdirSync(join(root, 'home/.local/state/yuzuos'), { recursive: true });
    writeFileSync(
      stateFile(env),
      JSON.stringify({
        desktop: '{"legacy":true}',
        wishes: { ...WISHES, wallpaper: 'sea', dark: true },
      }),
    );

    const store = openLayeredConfigStore(env, report);
    const loaded = JSON.parse(store.load()!);
    expect(loaded.desktop).toBe('{"legacy":true}');
    expect(loaded.wishes.wallpaper).toBe('sea');
    expect(loaded.wishes.dark).toBe(true);
  });

  it('applies declarative domain configs even when session.json does not exist yet', () => {
    mkdirSync(join(root, 'home/.config/yuzuos'), { recursive: true });
    writeFileSync(
      join(root, 'home/.config/yuzuos/appearance.json'),
      JSON.stringify({ dark: true, windowDecorations: 'system' }),
    );

    const store = openLayeredConfigStore(env, report);
    const loaded = JSON.parse(store.load()!);
    expect(loaded.desktop).toBe('');
    expect(loaded.wishes.dark).toBe(true);
    expect(loaded.wishes.windowDecorations).toBe('system');
    expect(loaded.wishes.dock).toBeUndefined();
  });
});

describe('Linux wallpaper pack discovery and user photo import', () => {
  it('loads the bundled Glide v2 pack manifest and loose user/system photos from disk', () => {
    const bundled = fileURLToPath(new URL('../share/yuzuos/wallpapers', import.meta.url));
    const userPictures = join(env.HOME, 'Pictures/Wallpapers');
    const systemBg = join(root, 'usr/share/backgrounds');
    mkdirSync(userPictures, { recursive: true });
    mkdirSync(systemBg, { recursive: true });
    writeFileSync(join(userPictures, 'mountain-mist.webp'), Buffer.from('RIFF0000WEBP'));
    writeFileSync(join(systemBg, 'distro-horizon.png'), Buffer.from('\x89PNG'));

    const registry = createBuiltinWallpaperRegistry();
    const scanned = wallpaperFolders(env, { bundled });
    expect(scanned).toContain(bundled);
    expect(scanned).toContain(userPictures);

    discoverDiskWallpapers({ env, bundled, registry, report });

    const glideOcean = registry.get('glide-ocean');
    expect(glideOcean?.kind).toBe('image');
    expect(glideOcean && 'src' in glideOcean.light ? glideOcean.light.src : '').toBe(
      join(bundled, 'glide/ocean-light.png'),
    );
    const moraine = registry.get('pacific-moraine-lake');
    expect(moraine?.kind).toBe('image');
    expect(moraine && 'src' in moraine.light ? moraine.light.src : '').toBe(
      join(bundled, 'pacific/moraine-lake.jpg'),
    );
    expect(registry.listVariants('custom').some((v) => v.name === 'Mountain Mist')).toBe(true);
    expect(registry.listVariants('pictures').some((v) => v.name === 'Distro Horizon')).toBe(true);
    expect(report).not.toHaveBeenCalled();
  });

  it('copies imported photos into ~/.local/share/yuzuos/wallpapers/user', () => {
    const src = join(root, 'sunset-beach.webp');
    writeFileSync(src, Buffer.from('RIFF1234WEBP'));
    const imported = importDiskWallpaper(src, env);
    expect(imported.name).toBe('Sunset Beach');
    expect(imported.diskPath).toContain(join(env.XDG_DATA_HOME, 'yuzuos/wallpapers/user'));
    expect(existsSync(imported.diskPath!)).toBe(true);
  });
});
