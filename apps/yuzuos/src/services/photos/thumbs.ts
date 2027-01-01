/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const SMALL_DIRECT_BYTES = 180_000;
const DIRECT_RASTER_EXT = /\.(png|jpe?g|jfif|webp|bmp|gif)$/i;
const DOWNSCALE_EXT = /\.(png|jpe?g|jfif|webp|bmp|avif)$/i;

/**
 * Generates and caches a small JPEG thumbnail on disk so native KGX `<Image>` decodes a tiny
 * local file on Rust's background threadpool instead of shipping multi-megabyte base64 strings
 * across N-API and uploading 4K bitmaps to the GPU atlas on the main thread.
 */
export function createLinuxImageThumbPath(thumbDir: string) {
  let ensuredDir = false;

  return async (id: string, key: string, maxSide: number): Promise<string | null> => {
    if (!id.startsWith('/') || !DIRECT_RASTER_EXT.test(id)) return null;
    const info = await stat(id).catch(() => null);
    if (!info || !info.isFile()) return null;

    // Already small raster images can be decoded directly from their original path by Rust.
    if (info.size <= SMALL_DIRECT_BYTES) return id;
    if (!DOWNSCALE_EXT.test(id)) return null;

    const digest = createHash('sha1')
      .update(`${key}\0${info.mtimeMs}\0${info.size}\0${maxSide}`)
      .digest('hex');
    const outPath = join(thumbDir, `${digest}.jpg`);
    if (existsSync(outPath)) return outPath;

    try {
      const img = await loadImage(id);
      const long = Math.max(img.width, img.height);
      if (long <= maxSide) return id;
      const scale = maxSide / long;
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = createCanvas(width, height);
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      const jpeg = await canvas.encode('jpeg', 82);
      if (!ensuredDir) {
        await mkdir(thumbDir, { recursive: true, mode: 0o700 });
        ensuredDir = true;
      }
      await writeFile(outPath, jpeg, { mode: 0o600 });
      return outPath;
    } catch {
      return null;
    }
  };
}
