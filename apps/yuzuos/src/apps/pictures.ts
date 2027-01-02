/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { IconLook } from '@kgx/desktop';
import { LayeredIcons } from '@kgx/desktop/programs';
import type { AppIcons } from '@kgx/icons/node';
import type { ShellIcon } from '@kgx/shell';
import { programOf } from '../programs/names.js';
import { cacheFolder } from './folders.js';
import type { IconThemes } from './theme.js';
import { overlay } from './variants.js';

export interface PicturesOptions {
  readonly icons: Pick<AppIcons, 'icon'>;
  readonly themes: Pick<IconThemes, 'find'>;
  /** Persistent disk cache directory for already-rendered PNG icons (eliminates boot flash). */
  readonly diskCacheDir?: string;
  /** A picture is there that was not before. */
  readonly onChange: () => void;
  readonly report: (message: string) => void;
}

const CACHE_SCHEMA = 'v2';

function diskPathOf(dir: string, key: string): string {
  const hash = createHash('sha256').update(`${CACHE_SCHEMA}:${key}`).digest('hex').slice(0, 24);
  return join(dir, `${hash}.png`);
}

/** The icons of all programs in the look that the person has chosen. */
export class Pictures {
  private readonly own = new LayeredIcons();
  private readonly made = new Map<string, string | null>();
  private readonly diskDir: string;

  constructor(private readonly options: PicturesOptions) {
    this.diskDir =
      options.diskCacheDir ?? join(cacheFolder(process.env), 'rendered-icons', CACHE_SCHEMA);
  }

  /** `icon` is what the desktop entry says, a name or a path. Nothing while it is being drawn. */
  get(id: string, icon: string | undefined, look: IconLook): ShellIcon | undefined {
    // Our own programs come in layers, which show the time and the day as well.
    const drawn = this.own.get(programOf(id) ?? id, look);
    if (drawn && (programOf(id) !== undefined || id === 'yuzuos-shell' || icon === undefined)) {
      return drawn;
    }
    const iconName =
      icon ?? (programOf(id) === undefined && !id.startsWith('window-') ? id : undefined);
    if (iconName === undefined) return undefined;
    const key = [id, iconName, look.appearance, look.tint, look.dark].join('/');
    if (!this.made.has(key)) {
      // Synchronously hydrate from persistent disk cache so Dock & Launchpad never flash
      // placeholder letters on shell startup.
      const cachedPath = diskPathOf(this.diskDir, key);
      if (existsSync(cachedPath)) {
        try {
          const bytes = readFileSync(cachedPath);
          if (bytes.length > 0) {
            this.made.set(key, `data:image/png;base64,${bytes.toString('base64')}`);
          }
        } catch {
          // Fall through to async regeneration on unreadable cache entry.
        }
      }
      if (!this.made.has(key)) {
        this.made.set(key, null);
        this.draw(key, id, iconName, look, cachedPath).catch((error: unknown) =>
          this.options.report(`the icon of ${id}: ${String(error)}`),
        );
      }
    }
    const src = this.made.get(key);
    if (!src) return undefined;
    // Third-party icons receive live Liquid Glass plates strictly in clear and tinted themes.
    const isGlassLook = look.appearance === 'clear' || look.appearance === 'tinted';
    return isGlassLook ? { src, glass: true } : src;
  }

  private async persist(path: string, bytes: Uint8Array): Promise<void> {
    try {
      await mkdir(this.diskDir, { recursive: true });
      await writeFile(path, bytes);
    } catch {
      // Best-effort cache write; never fail icon rendering.
    }
  }

  private async draw(
    key: string,
    id: string,
    icon: string,
    look: IconLook,
    cachedPath: string,
  ): Promise<void> {
    const { icons, themes, onChange } = this.options;
    const layer = await overlay(id, look).catch((error: unknown) => {
      this.options.report(`Local variant for ${id}: ${String(error)}`);
      return undefined;
    });
    if (layer) {
      this.made.set(key, `data:image/png;base64,${layer.toString('base64')}`);
      void this.persist(cachedPath, layer);
      onChange();
      return;
    }
    const source = await themes.find(icon);
    const style = { appearance: look.appearance, tint: look.tint };
    const isGlassLook = look.appearance === 'clear' || look.appearance === 'tinted';
    const made = source
      ? await icons.icon(source, {
          style,
          dark: look.dark,
          openPlate: isGlassLook,
        })
      : null;
    if (!made) return;
    const buf = Buffer.from(made.png);
    this.made.set(key, `data:image/png;base64,${buf.toString('base64')}`);
    void this.persist(cachedPath, buf);
    onChange();
  }
}
