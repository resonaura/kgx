/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SettingsPort } from '@kgx/desktop';
import type { Compositor } from '@kgx/spaces';
import type { Env } from '@kgx/yuzu-registry/node';
import {
  buildFirefoxUserChromeCss,
  buildFirefoxUserJs,
  findFirefoxProfileDirs,
} from './firefox.js';
import {
  buildGtk3Assets,
  buildGtk3Css,
  buildGtk4Css,
  buildGtkSettingsEntries,
  resolveToolkitPalette,
  type ToolkitWishes,
} from './lights-css.js';
import { buildQtColorScheme } from './qt.js';
import { renderTrafficLightRimPng } from './rim.js';

const CSS_BEGIN = '/* yuzuos:begin */';
const CSS_END = '/* yuzuos:end */';
const JS_BEGIN = '// yuzuos:begin';
const JS_END = '// yuzuos:end';

/** Replaces or appends a marker-delimited block without disturbing user content outside it. */
export function mergeMarkedBlock(
  existing: string,
  begin: string,
  end: string,
  body: string,
): string {
  const block = `${begin}\n${body.trim()}\n${end}`;
  const start = existing.indexOf(begin);
  const stop = start >= 0 ? existing.indexOf(end, start + begin.length) : -1;
  if (start >= 0 && stop >= 0) {
    const before = existing.slice(0, start).replace(/\s+$/, '');
    const after = existing.slice(stop + end.length).replace(/^\s+/, '');
    return [before, block, after].filter((part) => part.length > 0).join('\n\n') + '\n';
  }
  const trimmed = existing.trim();
  return trimmed.length > 0 ? `${trimmed}\n\n${block}\n` : `${block}\n`;
}

/** Updates specific keys inside named INI sections while preserving all other sections and keys. */
export function mergeIniSections(
  existing: string,
  updates: Readonly<Record<string, Readonly<Record<string, string>>>>,
): string {
  const lines = existing.length > 0 ? existing.replace(/\r\n/g, '\n').split('\n') : [];
  const remaining = new Map<string, Map<string, string>>(
    Object.entries(updates).map(([section, entries]) => [
      section,
      new Map(Object.entries(entries)),
    ]),
  );
  const out: string[] = [];
  let current: string | null = null;

  const flushSection = (name: string | null): void => {
    if (name === null) return;
    const pending = remaining.get(name);
    if (!pending || pending.size === 0) return;
    for (const [key, value] of pending) out.push(`${key}=${value}`);
    pending.clear();
  };

  for (const line of lines) {
    const header = /^\s*\[([^\]]+)\]\s*$/.exec(line);
    if (header) {
      flushSection(current);
      current = header[1]?.trim() ?? null;
      out.push(line);
      continue;
    }
    if (current !== null) {
      const pending = remaining.get(current);
      const pair = /^\s*([^#;=\s][^=]*?)\s*=/.exec(line);
      const key = pair?.[1]?.trim();
      if (pending && key !== undefined && pending.has(key)) {
        out.push(`${key}=${pending.get(key)}`);
        pending.delete(key);
        continue;
      }
    }
    out.push(line);
  }
  flushSection(current);

  for (const [section, pending] of remaining) {
    if (pending.size === 0) continue;
    if (out.length > 0 && out.at(-1)?.trim() !== '') out.push('');
    out.push(`[${section}]`);
    for (const [key, value] of pending) out.push(`${key}=${value}`);
  }
  return out.join('\n').replace(/\n*$/, '\n');
}

async function readOrEmpty(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return '';
  }
}

async function writeAtomic(path: string, content: string | Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  // Two of them may be written within one millisecond.
  const temp = `${path}.yuzu-${process.pid}-${randomUUID()}.tmp`;
  if (typeof content === 'string') await writeFile(temp, content, 'utf8');
  else await writeFile(temp, content);
  await rename(temp, path);
}

export function toolkitConfigDir(env: Env): string {
  const home = env.HOME ?? homedir();
  return env.XDG_CONFIG_HOME || join(home, '.config');
}

/**
 * Writes YuzuOS traffic-light CSS and palette/layout configs for GTK 3 (using local SVG files),
 * GTK 4 (libadwaita), Firefox (`chrome/userChrome.css` + `user.js` in existing profiles), and
 * Qt 5/6 (`qt5ct`/`qt6ct`), preserving existing user rules outside the YuzuOS markers.
 */
export async function syncToolkitThemes(
  wishes: ToolkitWishes,
  env: Env,
  report?: (message: string) => void,
): Promise<void> {
  const config = toolkitConfigDir(env);
  const gtk3AssetDir = join(config, 'gtk-3.0/yuzuos-assets');
  const gtk3Assets = buildGtk3Assets(wishes);
  const gtkSettings = buildGtkSettingsEntries(wishes);
  const gtk3Css = buildGtk3Css(wishes, gtk3AssetDir);
  const gtk4Css = buildGtk4Css(wishes);
  const qtColors = buildQtColorScheme(wishes);
  const palette = resolveToolkitPalette(wishes);
  const firefoxCss = buildFirefoxUserChromeCss(wishes);
  const firefoxUserJs = buildFirefoxUserJs();

  const tasks: Promise<void>[] = [
    ...Object.entries(gtk3Assets).map(([name, svg]) => writeAtomic(join(gtk3AssetDir, name), svg)),
    ...(palette.highContrast
      ? []
      : [writeAtomic(join(gtk3AssetDir, 'rim.png'), renderTrafficLightRimPng(palette.dark))]),
    (async () => {
      const path = join(config, 'gtk-3.0/gtk.css');
      const next = mergeMarkedBlock(await readOrEmpty(path), CSS_BEGIN, CSS_END, gtk3Css);
      await writeAtomic(path, next);
    })(),
    (async () => {
      const path = join(config, 'gtk-4.0/gtk.css');
      const next = mergeMarkedBlock(await readOrEmpty(path), CSS_BEGIN, CSS_END, gtk4Css);
      await writeAtomic(path, next);
    })(),
    (async () => {
      const path = join(config, 'gtk-3.0/settings.ini');
      const next = mergeIniSections(await readOrEmpty(path), { Settings: gtkSettings });
      await writeAtomic(path, next);
    })(),
    (async () => {
      const path = join(config, 'gtk-4.0/settings.ini');
      const next = mergeIniSections(await readOrEmpty(path), { Settings: gtkSettings });
      await writeAtomic(path, next);
    })(),
    (async () => {
      const profiles = await findFirefoxProfileDirs(env);
      await Promise.all(
        profiles.flatMap((profile) => [
          (async () => {
            const path = join(profile, 'chrome/userChrome.css');
            const next = mergeMarkedBlock(await readOrEmpty(path), CSS_BEGIN, CSS_END, firefoxCss);
            await writeAtomic(path, next);
          })(),
          (async () => {
            const path = join(profile, 'user.js');
            const next = mergeMarkedBlock(await readOrEmpty(path), JS_BEGIN, JS_END, firefoxUserJs);
            await writeAtomic(path, next);
          })(),
        ]),
      );
    })(),
  ];

  // Only update dconf button-layout when running as the YuzuOS session itself so nested dev runs
  // inside GNOME/KDE never overwrite the host desktop's window button layout.
  if (env.XDG_CURRENT_DESKTOP === 'YuzuOS') {
    tasks.push(
      new Promise<void>((resolveDone) => {
        execFile(
          'gsettings',
          ['set', 'org.gnome.desktop.wm.preferences', 'button-layout', 'close,minimize,maximize:'],
          { env: env as NodeJS.ProcessEnv },
          () => resolveDone(),
        );
      }),
    );
  }

  for (const variant of ['qt5ct', 'qt6ct'] as const) {
    const colorPath = join(config, variant, 'colors/yuzuos.conf');
    const confPath = join(config, variant, `${variant}.conf`);
    tasks.push(
      (async () => {
        await writeAtomic(colorPath, `${qtColors}\n`);
        const next = mergeIniSections(await readOrEmpty(confPath), {
          Appearance: {
            color_scheme_path: colorPath,
            custom_palette: 'true',
            style: 'Fusion',
          },
          Fonts: {
            fixed: `"${palette.monoFont},10,-1,5,400,0,0,0,0,0"`,
            general: `"${palette.uiFont},10,-1,5,400,0,0,0,0,0"`,
          },
        });
        await writeAtomic(confPath, next);
      })(),
    );
  }

  const results = await Promise.allSettled(tasks);
  for (const result of results) {
    if (result.status === 'rejected') {
      report?.(`toolkit theme sync: ${String(result.reason)}`);
    }
  }
}

/** Keeps compositor decoration policy and GTK3/GTK4/Qt traffic-light themes synced with `SettingsPort`. */
export function followToolkitThemes(options: {
  readonly port: Pick<SettingsPort, 'state' | 'subscribe'>;
  readonly compositor: Pick<Compositor, 'setDecorationPolicy'>;
  readonly env: Env;
  readonly report?: (message: string) => void;
}): () => void {
  const { port, compositor, env, report } = options;
  const applyPolicy = (): void => {
    const mode = port.state().wishes.windowDecorations;
    compositor.setDecorationPolicy?.(mode === 'system' ? 'force-server' : 'prefer-server');
  };
  const keyOf = (): string => {
    const w = port.state().wishes;
    return JSON.stringify([
      w.dark,
      w.accent,
      w.onAccent,
      w.tintColors,
      w.wallpaper,
      w.contrast,
      w.fonts.ui,
      w.fonts.mono,
    ]);
  };
  applyPolicy();
  let seenDecorations = port.state().wishes.windowDecorations;
  let seenKey = keyOf();
  let timer: ReturnType<typeof setTimeout> | undefined;
  void syncToolkitThemes(port.state().wishes, env, report);
  const stop = port.subscribe(() => {
    const { wishes } = port.state();
    if (wishes.windowDecorations !== seenDecorations) {
      seenDecorations = wishes.windowDecorations;
      applyPolicy();
    }
    const next = keyOf();
    if (next !== seenKey) {
      seenKey = next;
      clearTimeout(timer);
      timer = setTimeout(() => {
        void syncToolkitThemes(port.state().wishes, env, report);
      }, 80);
    }
  });
  return () => {
    clearTimeout(timer);
    stop();
  };
}
