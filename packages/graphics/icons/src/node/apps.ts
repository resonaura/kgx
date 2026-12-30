/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  resolveIconStyle,
  type IconAppearance,
  type IconStyleSettings,
  type ResolvedIconVariation,
} from '../appearance.js';
import { sniffImageMime, type RasterDecoder } from './decode.js';
import { IconRenderService, type IconSourceJob } from './service.js';

/** The path of an image, or its bytes. */
export type AppIconSource = string | Uint8Array;

export interface AppIconVariant {
  readonly appearance: IconAppearance;
  readonly variation: ResolvedIconVariation;
  /** A PNG of the whole tile with its corners, ready for an image element. */
  readonly png: Uint8Array;
}

/** Every look of one icon. */
export interface AppIconVariants {
  readonly light: AppIconVariant;
  readonly dark: AppIconVariant;
  readonly clearLight: AppIconVariant;
  readonly clearDark: AppIconVariant;
  readonly tintedLight: AppIconVariant;
  readonly tintedDark: AppIconVariant;
}

export interface AppIconOptions {
  /** Drawn icons stay here between runs. */
  readonly cacheRoot: string;
  /** Pixels a side of the drawn tile, 256 by default. */
  readonly size?: number;
  /** The largest size the tile is shown at, in points; the rim is as fine as it needs. */
  readonly displaySize?: number;
  readonly decode?: RasterDecoder;
  /** The C++ worker, when it is not where the package builds it. */
  readonly workerBinaryPath?: string;
  readonly allowCpp?: boolean;
}

export interface AppIconLook {
  readonly style?: Partial<IconStyleSettings>;
  /** Whether the desktop is dark, for styles that follow it. */
  readonly dark?: boolean;
  /** The accent of the desktop, as a name or `#rrggbb`, for a tint that follows it. */
  readonly accent?: string;
  /** Leave clear icon plate transparent so the host renders live glass behind it. */
  readonly openPlate?: boolean;
}

/** The icons of applications for a shell: one image in, any of its looks out. */
export interface AppIcons {
  /** One look, or null when nothing here can read the image. */
  icon(source: AppIconSource, look?: AppIconLook): Promise<AppIconVariant | null>;
  /** All looks; the tinted ones in `accent`. */
  variants(source: AppIconSource, accent?: string): Promise<AppIconVariants | null>;
  /** Draws icons ahead of time, after those that a call waits for. */
  prepare(sources: readonly string[]): Promise<void>;
  dispose(): Promise<void>;
}

/** The content is the key: a program that brings a new icon gets a new one, under the same path. */
async function job(source: AppIconSource): Promise<IconSourceJob> {
  const bytes = typeof source === 'string' ? await readFile(source) : Buffer.from(source);
  const mime = sniffImageMime(bytes) ?? 'image/png';
  return {
    key: createHash('sha256').update(bytes).digest('hex'),
    fetchSource: async () => ({
      dataUri: `data:${mime};base64,${bytes.toString('base64')}`,
      isFallback: false,
    }),
  };
}

export function createAppIcons(options: AppIconOptions): AppIcons {
  const service = new IconRenderService({
    cacheRoot: options.cacheRoot,
    tileSize: options.size ?? 256,
    workerBinaryPath: options.workerBinaryPath,
    allowCpp: options.allowCpp,
    decode: options.decode,
  });
  const displaySize = options.displaySize ?? 64;

  async function draw(source: IconSourceJob, look: AppIconLook): Promise<AppIconVariant | null> {
    const { appearance, variation, tintHex } = resolveIconStyle(
      look.style,
      look.dark ?? false,
      look.accent,
    );
    const { png } = await service.resolveTile({
      source,
      appearance,
      variation,
      tintHex,
      displaySize,
      ...(look.openPlate ? { openPlate: true } : {}),
    });
    return png && { appearance, variation, png };
  }

  return {
    icon: async (source, look = {}) => draw(await job(source), look),
    async variants(source, accent) {
      const item = await job(source);
      const look = (appearance: IconAppearance, variation: ResolvedIconVariation) =>
        draw(item, { style: { appearance, variation }, accent });
      const light = await look('default', 'light');
      const dark = await look('dark', 'dark');
      const clearLight = await look('clear', 'light');
      const clearDark = await look('clear', 'dark');
      const tintedLight = await look('tinted', 'light');
      const tintedDark = await look('tinted', 'dark');
      if (!light || !dark || !clearLight || !clearDark || !tintedLight || !tintedDark) return null;
      return { light, dark, clearLight, clearDark, tintedLight, tintedDark };
    },
    async prepare(sources) {
      await service.init();
      const jobs = await Promise.allSettled(sources.map((source) => job(source)));
      service.enqueueBackground(
        jobs.flatMap((item) => (item.status === 'fulfilled' ? [item.value] : [])),
      );
    },
    dispose: () => service.dispose(),
  };
}
