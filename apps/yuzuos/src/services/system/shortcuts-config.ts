/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync, readFileSync, renameSync, watch, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { CaptureBackend, StorePort } from '@kgx/desktop';
import type { Compositor } from '@kgx/spaces';
import type { Env } from '@kgx/yuzu-registry/node';
import { cacheFolder } from '../../apps/folders.js';
import { openStore } from '../store.js';
import type { DrmContentGuard } from '../privacy/drm-guard.js';
import { createLinuxCaptureBackend } from './capture.js';

export function shortcutsConfigFile(env: Env): string {
  const base = env.XDG_CONFIG_HOME || join(env.HOME ?? '/', '.config');
  return join(base, 'yuzuos', 'shortcuts.json');
}

export interface WatchedShortcutsStore {
  readonly store: StorePort;
  readonly path: string;
  readonly watch: (onReload: (raw: string) => void) => () => void;
}

/**
 * Persists Global Keyboard Shortcut overrides and custom App Shortcuts to
 * `~/.config/yuzuos/shortcuts.json` with debounced `fs.watch` hot-reload support.
 */
export function openShortcutsConfig(
  env: Env,
  report: (message: string) => void,
): WatchedShortcutsStore {
  const file = shortcutsConfigFile(env);
  let lastWritten = '';

  const read = (): string | null => {
    try {
      return readFileSync(file, 'utf8');
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
        report(`Shortcuts config ${file} could not be read: ${String(error)}`);
      }
      return null;
    }
  };

  const store: StorePort = {
    load: read,
    save: (text) => {
      try {
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
        lastWritten = text;
        writeFileSync(`${file}.new`, text, { mode: 0o600 });
        renameSync(`${file}.new`, file);
      } catch (error) {
        report(`Shortcuts config ${file} could not be saved: ${String(error)}`);
      }
    },
  };

  const watchFile = (onReload: (raw: string) => void): (() => void) => {
    try {
      mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    } catch {
      return () => undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const trigger = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const raw = read();
        if (raw !== null && raw !== lastWritten) {
          lastWritten = raw;
          onReload(raw);
        }
      }, 120);
    };
    try {
      const watcher = watch(dirname(file), (_event, filename) => {
        if (!filename || filename === 'shortcuts.json') trigger();
      });
      return () => {
        clearTimeout(timer);
        watcher.close();
      };
    } catch {
      return () => clearTimeout(timer);
    }
  };

  return { store, path: file, watch: watchFile };
}

export interface TahoeSystemPorts {
  readonly ports: {
    readonly shortcutsStore: StorePort;
    readonly controlsStore: StorePort;
    readonly captureStore: StorePort;
    readonly captureBackend: CaptureBackend;
  };
  readonly watchShortcuts: (onReload: (raw: string) => void) => () => void;
}

export function openTahoePorts(options: {
  readonly env: Env;
  readonly compositor?: Compositor | undefined;
  readonly drmGuard?: DrmContentGuard | undefined;
  readonly onRecording?: (active: boolean, withMic: boolean) => void;
  readonly places: { readonly desktop?: string; readonly documents?: string };
  readonly revealInFiles: (savedPath: string) => void;
  readonly report: (message: string) => void;
}): TahoeSystemPorts {
  const { env, compositor, drmGuard, onRecording, places, revealInFiles, report } = options;
  const shortcuts = openShortcutsConfig(env, report);
  return {
    watchShortcuts: shortcuts.watch,
    ports: {
      shortcutsStore: shortcuts.store,
      controlsStore: openStore(`${cacheFolder(env)}/controls.json`, report),
      captureStore: openStore(`${cacheFolder(env)}/capture.json`, report),
      captureBackend: createLinuxCaptureBackend({
        env,
        compositor,
        drmGuard,
        ...(onRecording ? { onRecording } : {}),
        places: {
          ...(places.desktop ? { desktop: places.desktop } : {}),
          ...(places.documents ? { documents: places.documents } : {}),
        },
        revealInFiles,
        report,
      }),
    },
  };
}
