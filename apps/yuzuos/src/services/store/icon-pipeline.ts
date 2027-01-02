/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decodeWithCanvas } from '@kgx/icons/canvas';
import { createAppIcons, type AppIcons } from '@kgx/icons/node';
import type { Env } from '@kgx/yuzu-registry/node';
import { cacheFolder } from '../../apps/folders.js';

export interface StoreIconCompositor {
  /**
   * Composites any third-party app icon (Flathub HTTPS URL, local Flatpak icon, AppImage icon,
   * or Windows `.exe` extracted PE icon) through YuzuOS's `@kgx/icons` compositor into a uniform
   * Liquid Glass squircle PNG, returning a data URI and cached PNG path.
   */
  readonly composite: (
    source: string,
    options?: { readonly dark?: boolean; readonly writeTo?: string },
  ) => Promise<{ readonly dataUri: string; readonly cachePath: string } | null>;
  readonly dispose: () => Promise<void>;
}

/**
 * Automated App Icon Compositor Pipeline backed by `@kgx/icons/node` (`createAppIcons`).
 * Applies uniform superellipse squircle masking, adaptive background tone for transparent glyphs,
 * Liquid Glass specular rim, and elevation shadow to every third-party Linux and Windows app.
 */
export function createStoreIconCompositor(
  env: Env = process.env,
  report: (message: string) => void = () => undefined,
): StoreIconCompositor {
  const cacheRoot = join(cacheFolder(env), 'store-icons');
  const rawDir = join(cacheRoot, 'raw');
  const outDir = join(cacheRoot, 'composited');
  const icons: AppIcons = createAppIcons({
    cacheRoot: join(cacheRoot, 'engine'),
    decode: decodeWithCanvas,
  });

  const downloadIfRemote = async (source: string, key: string): Promise<string | null> => {
    if (!/^https?:\/\//i.test(source)) {
      return existsSync(source) ? source : null;
    }
    const ext = source.toLowerCase().includes('.svg') ? 'svg' : 'png';
    const rawPath = join(rawDir, `${key}.${ext}`);
    if (existsSync(rawPath)) return rawPath;
    try {
      const resp = await fetch(source, { signal: AbortSignal.timeout(8_000) });
      if (!resp.ok) return null;
      const buf = Buffer.from(await resp.arrayBuffer());
      await mkdir(rawDir, { recursive: true, mode: 0o700 });
      await writeFile(rawPath, buf);
      return rawPath;
    } catch (err) {
      report(`Icon fetch (${source}): ${String(err)}`);
      return null;
    }
  };

  return {
    composite: async (source, options = {}) => {
      if (!source.trim()) return null;
      const key = createHash('sha1')
        .update(`${source}:${options.dark ? 'd' : 'l'}`)
        .digest('hex');
      const cachePath = join(outDir, `${key}.png`);
      try {
        let pngBytes: Buffer;
        if (existsSync(cachePath)) {
          pngBytes = await readFile(cachePath);
        } else {
          const localInput = await downloadIfRemote(source, key);
          if (!localInput) return null;
          const rendered = await icons.icon(localInput, {
            style: { appearance: 'default', tintColor: 'automatic' },
            dark: options.dark ?? false,
            openPlate: false,
          });
          if (!rendered?.png) return null;
          pngBytes = Buffer.from(rendered.png);
          await mkdir(outDir, { recursive: true, mode: 0o700 });
          await writeFile(cachePath, pngBytes);
        }

        if (options.writeTo) {
          await writeFile(options.writeTo, pngBytes).catch(() => undefined);
        }

        return {
          dataUri: `data:image/png;base64,${pngBytes.toString('base64')}`,
          cachePath,
        };
      } catch (err) {
        report(`Icon compositor (${source}): ${String(err)}`);
        return null;
      }
    },
    dispose: () => icons.dispose(),
  };
}
