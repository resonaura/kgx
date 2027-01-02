/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createCanvas, DOMMatrix, ImageData, loadImage, Path2D } from '@napi-rs/canvas';
import { createValue, type Value } from '@kgx/desktop';
import type { KazumiGXRenderer } from '@kgx/native';
import {
  installCanvasBackend,
  installKgxCanvasGlobals,
  type CanvasBackend,
} from '@kgx/renderer-canvas/portable';
import type { AppIconPaths, RgbaIconImage } from '@kgx/platform-desktop';
import type { BatteryState } from '@kgx/shell';
import {
  createCustomImageVariant,
  familyFromPackManifest,
  getGlobalWallpaperRegistry,
  type WallpaperPackManifest,
} from '@kgx/ui';

const execFileAsync = promisify(execFile);
const req = createRequire(import.meta.url);

/** Installs `@napi-rs/canvas` for KGX's native Skia canvas host (`Maps`, `Charts`, `Photos`). */
export function installSkiaCanvas(): void {
  const backend: CanvasBackend = {
    createCanvas,
    ImageData,
    readImage: (bytes: Uint8Array) => loadImage(bytes),
    shapes: { DOMMatrix, Path2D },
    createWebGL2Context: (...given) => {
      const mod = req('@kgx/renderer-canvas/webgl') as typeof import('@kgx/renderer-canvas/webgl');
      return mod.createNativeWebGL2Context(...given);
    },
  };
  installCanvasBackend(backend);
  installKgxCanvasGlobals();
}

const CORE_NATIVE_FONT_RE = /^(inter|jetbrains-mono)-[0-9]+i?\.(ttf|otf)$/i;
const WALLPAPER_IMAGE_EXT = /\.(webp|png|jpe?g|avif)$/i;

/**
 * Registers only the small core UI & monospace font faces (`Inter` + `JetBrains Mono`)
 * instead of all 92 MB of web-only Noto/emoji TTFs, since native OS font fallback handles
 * system scripts and emoji without adding 1.5 s to startup.
 */
export function loadBundledNativeFonts(repoRoot: string): readonly Uint8Array[] {
  const dir = resolve(repoRoot, 'apps/studio/public/fonts');
  if (!existsSync(dir)) return [];
  const out: Uint8Array[] = [];
  for (const name of readdirSync(dir)) {
    if (!CORE_NATIVE_FONT_RE.test(name)) continue;
    try {
      out.push(new Uint8Array(readFileSync(join(dir, name))));
    } catch {
      // Skip unreadable font file.
    }
  }
  return out;
}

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

function safePackAsset(packDir: string, relativeFile: string): string {
  const root = resolve(packDir);
  const full = resolve(root, relativeFile);
  if (!full.startsWith(`${root}/`) && !full.startsWith(`${root}\\`) && full !== root) {
    throw new Error(`Wallpaper asset escapes pack directory: ${relativeFile}`);
  }
  return full;
}

/**
 * Registers bundled YuzuOS wallpaper packs (`glide`, `pacific`) and user sandbox photos
 * using real absolute disk paths so the native KGX engine loads them directly without
 * attempting web-relative `/wallpapers/...` URLs.
 */
export function registerBundledNativeWallpapers(
  repoRoot: string,
  userWallpapersDir?: string,
): number {
  const registry = getGlobalWallpaperRegistry();
  const bundledCandidates = [
    resolve(repoRoot, 'apps/yuzuos/share/yuzuos/wallpapers'),
    resolve(repoRoot, 'apps/studio/public/wallpapers'),
  ];
  const bundledDir = bundledCandidates.find((d) => existsSync(d));
  let registered = 0;

  if (bundledDir) {
    for (const name of readdirSync(bundledDir)) {
      if (name.startsWith('.')) continue;
      const packDir = join(bundledDir, name);
      try {
        if (!statSync(packDir).isDirectory()) continue;
        const manifestFile = join(packDir, 'wallpaper.json');
        if (!existsSync(manifestFile)) continue;
        const parsed: unknown = JSON.parse(readFileSync(manifestFile, 'utf8'));
        if (!isPackManifest(parsed)) continue;
        registry.registerFamily(
          familyFromPackManifest(parsed, (rel) => safePackAsset(packDir, rel), 'system'),
        );
        registered += parsed.variants.length;
      } catch {
        // Ignore malformed pack.
      }
    }
  }

  if (userWallpapersDir && existsSync(userWallpapersDir)) {
    for (const name of readdirSync(userWallpapersDir)) {
      if (name.startsWith('.') || !WALLPAPER_IMAGE_EXT.test(name)) continue;
      const full = join(userWallpapersDir, name);
      try {
        if (!statSync(full).isFile()) continue;
        const base = basename(name, extname(name));
        const slug = `user-wallpapers-${base.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`;
        const label = base.replaceAll(/[-_]+/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
        registry.registerVariant(
          createCustomImageVariant({
            id: slug,
            name: label,
            src: full,
            diskPath: full,
            origin: 'user',
            familyId: 'custom-photos',
          }),
          { name: 'Your Photos', subtitle: 'Custom images and folders' },
        );
        registered += 1;
      } catch {
        // Ignore unreadable user wallpaper file.
      }
    }
  }

  return registered;
}

/** Opens an external URL cleanly using the host OS default handler (macOS / Linux / Windows). */
export function openExternalUrl(url: string): void {
  if (!/^https?:\/\//i.test(url)) return;
  if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

/** Reveals a native host directory in Finder (macOS), Explorer (Windows), or file manager (Linux). */
export function revealInHostFileManager(hostPath: string): void {
  if (process.platform === 'darwin') {
    spawn('open', [hostPath], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'win32') {
    spawn('explorer.exe', [hostPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
  } else {
    spawn('xdg-open', [hostPath], { detached: true, stdio: 'ignore' }).unref();
  }
}

/** Polls real OS battery state across macOS (`pmset`), Linux (`/sys`), and Windows (`Win32_Battery`). */
export function createHostBatteryValue(): {
  readonly port: Value<BatteryState>;
  readonly stop: () => void;
} {
  const state = createValue<BatteryState>({
    available: false,
    level: 100,
    charging: false,
    plugged: true,
    lowPower: false,
    detail: 'AC Power',
  });

  const poll = async (): Promise<void> => {
    try {
      if (process.platform === 'darwin') {
        const { stdout } = await execFileAsync('pmset', ['-g', 'batt'], {
          timeout: 2000,
          encoding: 'utf8',
        });
        const pct = /(\d+)%/.exec(stdout);
        const plugged = /AC Power/i.test(stdout);
        const charging = /;\s*charging\b/i.test(stdout);
        const rem = /(\d+:\d+)\s+remaining/i.exec(stdout);
        if (pct) {
          state.set((prev) => ({
            ...prev,
            available: true,
            level: Number.parseInt(pct[1]!, 10),
            plugged,
            charging,
            detail: rem ? `${rem[1]} remaining` : plugged ? 'Plugged in' : 'On battery',
          }));
        }
      } else if (process.platform === 'linux') {
        const base = '/sys/class/power_supply/BAT0';
        if (existsSync(base)) {
          const cap = Number.parseInt(readFileSync(`${base}/capacity`, 'utf8').trim(), 10);
          const status = readFileSync(`${base}/status`, 'utf8').trim();
          state.set((prev) => ({
            ...prev,
            available: Number.isFinite(cap),
            level: Number.isFinite(cap) ? cap : prev.level,
            charging: status === 'Charging',
            plugged: status !== 'Discharging',
            detail: status,
          }));
        }
      } else if (process.platform === 'win32') {
        const { stdout } = await execFileAsync(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            'Get-CimInstance Win32_Battery | Select-Object EstimatedChargeRemaining,BatteryStatus | ConvertTo-Json -Compress',
          ],
          { timeout: 3000, encoding: 'utf8', windowsHide: true },
        );
        if (stdout.trim()) {
          const raw = JSON.parse(stdout) as {
            EstimatedChargeRemaining?: number;
            BatteryStatus?: number;
          };
          const b = Array.isArray(raw) ? raw[0] : raw;
          if (b && typeof b.EstimatedChargeRemaining === 'number') {
            const charging = [6, 7, 8, 9].includes(b.BatteryStatus ?? 0);
            state.set((prev) => ({
              ...prev,
              available: true,
              level: b.EstimatedChargeRemaining,
              charging,
              plugged: charging || b.BatteryStatus === 2,
              detail: charging ? 'Charging' : 'On battery',
            }));
          }
        }
      }
    } catch {
      // Desktop without battery or restricted shell; leave AC default.
    }
  };

  void poll();
  const timer = setInterval(() => void poll(), 30_000);
  return { port: state, stop: () => clearInterval(timer) };
}

/** Captures a real GPU screenshot of the native KGX window straight into YuzuOS Pictures. */
export async function captureNativeScreenshot(
  renderer: KazumiGXRenderer,
  sandboxHostRoot: string,
): Promise<string> {
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '.');
  const out = join(sandboxHostRoot, 'Pictures', `Screenshot ${stamp}.png`);
  renderer.captureScreenshot(out);
  return out;
}

/** Resolves the bundled per-platform YuzuOS app icon files (`.icns`, `.ico`, `.png`). */
export function resolveDesktopIconPaths(appRoot: string): AppIconPaths {
  return {
    macos: resolve(appRoot, 'assets/yuzu.icns'),
    windows: resolve(appRoot, 'assets/yuzu.ico'),
    linux: resolve(appRoot, 'assets/yuzu.png'),
  };
}

/** Decodes a PNG icon into a square RGBA8 buffer (used for Linux X11 `_NET_WM_ICON`). */
export async function decodePngIconRgba(
  pngPath: string,
  size = 128,
): Promise<RgbaIconImage | undefined> {
  if (!existsSync(pngPath)) return undefined;
  try {
    const img = await loadImage(readFileSync(pngPath));
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);
    return {
      width: size,
      height: size,
      data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    };
  } catch {
    return undefined;
  }
}
