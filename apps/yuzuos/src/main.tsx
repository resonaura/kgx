/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import * as React from 'react';
import { createCompositor, type CompositorRenderer } from '@kgx/compositor';
import { Desktop, ShellGuard, WISHES, type DesktopShell, type Wishes } from '@kgx/desktop';
import type { HapticPort } from '@kgx/haptics';
import { openDesktopHaptics, type DesktopHaptics } from '@kgx/haptics/desktop';
import { openWindow, useWindowSize } from '@kgx/react';
import { KGX_CANVAS_HOST } from '@kgx/renderer-canvas/portable';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import { configFolder } from './apps/folders.js';
import { provideCanvas } from './host/canvas.js';
import { appIdOf } from './programs/names.js';
import { useScreens } from './services/displays/layout.js';
import { openDisplays, type OpenedDisplays } from './services/displays/open.js';
import { keyboardOf } from './services/keyboard.js';
import { attachMusicNowPlaying } from './services/music/now-playing.js';
import { openSystem, type System } from './system.js';

/** What a new person finds in the dock. */
const FIRST: Partial<Wishes> = {
  wallpaper: 'glide-ocean',
  wallpaperBehavior: 'automatic',
  dock: {
    ...WISHES.dock,
    apps: [
      'files',
      'app-store',
      'messages',
      'phone-mirror',
      'notes',
      'weather',
      'locator',
      'calendar',
      'reminders',
      'photos',
      'music',
      'cinema',
      'clock',
      'calculator',
      'fonts',
      'settings',
      'monitor',
    ].map(appIdOf),
  },
};

/** The process before this one fell, and `bin/yuzuos` has started this one. */
const fell = process.env.YUZU_FELL === '1';
delete process.env.YUZU_FELL;

const report = (message: string): void => console.error(`yuzuos: ${message}`);

// Set kernel thread/process name (`/proc/self/comm`) to `yuzuos-shell` so ps, top, and
// Activity Monitor identify the compositor/shell cleanly instead of generic `bun`.
if (process.platform === 'linux') {
  try {
    const bunFfi = 'bun:ffi';
    const ffi = (await import(bunFfi)) as {
      dlopen: (lib: string, symbols: Record<string, unknown>) => {
        symbols: { prctl: (opt: number, arg2: Uint8Array, a3: number, a4: number, a5: number) => number };
      };
    };
    const libc = ffi.dlopen('libc.so.6', {
      prctl: { args: ['i32', 'ptr', 'u64', 'u64', 'u64'], returns: 'i32' },
    });
    libc.symbols.prctl(15, new TextEncoder().encode('yuzuos-shell\0'), 0, 0, 0);
  } catch {
    // Non-Bun runtime or missing libc symbol; keep default comm.
  }
}

const CONTENT_HOST = { ...KGX_CONTENT_HOST, ...KGX_CANVAS_HOST };
provideCanvas();

function Session({
  system,
  haptics,
  onShell,
}: {
  readonly system: System;
  readonly haptics?: HapticPort;
  readonly onShell: (shell: DesktopShell) => void;
}) {
  const { width, height } = useWindowSize();
  const screens = useScreens(system.ports.displays, width, height);
  React.useEffect(() => {
    // On bare-metal DRM, the Rust DRM backend pushes full per-output specs (native scale, mode,
    // refresh, transform) directly to Wayland clients. Only push logical rectangles in nested/Sway.
    if (compositor.state().backend === 'drm') return;
    // One screen is the whole window, which the compositor knows by itself.
    compositor.placeScreens?.(screens.length > 1 ? screens : []);
  }, [screens]);
  if (width === 0 || height === 0) return null;
  return (
    <KgxUiProvider contentHost={CONTENT_HOST} design={mizu} {...(haptics ? { haptics } : {})}>
      <ShellGuard session={system.ports.session}>
        <Desktop
          ports={system.ports}
          wishes={FIRST}
          screens={screens}
          fell={fell}
          onShell={onShell}
        />
      </ShellGuard>
    </KgxUiProvider>
  );
}

/**
 * Session backend selection:
 * - `--nested`: always runs inside an existing Wayland/X11 desktop window.
 * - `--drm` or `KGX_SESSION=drm` or no `WAYLAND_DISPLAY`/`DISPLAY`: bare-metal DRM/KMS backend.
 */
const nested = process.argv.includes('--nested');
const drm =
  !nested &&
  (process.argv.includes('--drm') ||
    process.env.KGX_SESSION?.toLowerCase() === 'drm' ||
    (!process.env.WAYLAND_DISPLAY && !process.env.DISPLAY));
// Child apps connect as Wayland clients; they must not inherit the shell's DRM selector.
delete process.env.KGX_SESSION;
const APP_ID = 'com.kazumigx.yuzuos';
const window = openWindow(null, {
  title: 'YuzuOS',
  appId: APP_ID,
  width: 1280,
  height: 800,
  fullscreen: !nested,
  drm: nested ? false : drm,
});

const renderer: CompositorRenderer = window.renderer;
const compositor = createCompositor(renderer);
let shell: DesktopShell | undefined;
let system: System | undefined;
let displays: OpenedDisplays | undefined;
let haptics: DesktopHaptics | undefined;
let stopMusicNowPlaying: (() => void) | undefined;

/** Waits briefly for the first compositor state snapshot (socket + DRM backend/outputs). */
function waitForCompositorReady(timeoutMs = 2500): Promise<void> {
  if (compositor.state().socket !== undefined || compositor.state().error !== undefined) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      unsub();
      resolve();
    }, timeoutMs);
    const unsub = compositor.subscribe(() => {
      if (compositor.state().socket !== undefined || compositor.state().error !== undefined) {
        clearTimeout(timer);
        unsub();
        resolve();
      }
    });
  });
}

/** On a bare screen the end can wait for a driver for ever. Another process then ends this one. */
const endForSure = (): void => {
  if (!drm) return;
  const wait = `sleep 4; kill -9 ${process.pid} 2>/dev/null`;
  spawn('sh', ['-c', wait], { detached: true, stdio: 'ignore' }).unref();
};

/** Saves the arrangement first: once the compositor is gone, so are the windows. */
const leave = (): void => {
  shell?.save();
  stopMusicNowPlaying?.();
  haptics?.close();
  system?.stop();
  displays?.stop();
  compositor.stop();
  window.close();
  endForSure();
};

/** `bin/yuzuos` starts the shell again when it ends with this. */
const AGAIN = 75;
const again = process.env.YUZU_RESTARTS === '1';
/** The same said by a file, for a process that was ended by force. */
const marker = process.env.YUZU_AGAIN;
// They say nothing to the programs of this shell.
delete process.env.YUZU_RESTARTS;
delete process.env.YUZU_AGAIN;
const restart = (): void => {
  process.exitCode = AGAIN;
  if (marker) writeFileSync(marker, '');
  leave();
};

const failed = compositor.subscribe(() => {
  const { error } = compositor.state();
  if (error === undefined) return;
  failed();
  report(error);
  process.exitCode = 1;
  leave();
});

try {
  // For the menus of the shell, and of the programs that it starts.
  process.env.KGX_KEY_STYLE ||= await keyboardOf(process.env);
  if (!nested) {
    await waitForCompositorReady();
    displays = await openDisplays({
      env: { ...process.env },
      appId: APP_ID,
      compositor,
      report,
    }).catch((error: unknown) => {
      report(`Displays: ${String(error)}`);
      return undefined;
    });
  }
  // It gives power over the whole session, which is not for the programs of this shell.
  delete process.env.SWAYSOCK;
  delete process.env.I3SOCK;
  system = await openSystem({
    compositor,
    env: process.env,
    nested,
    displays: displays?.port,
    leave,
    restart: again ? restart : undefined,
    copy: (text) => window.renderer.writeToClipboard(text),
    report,
  });
  haptics = await openDesktopHaptics(configFolder(process.env), () => true).catch(
    (error: unknown) => {
      report(`Haptics: ${String(error)}`);
      return undefined;
    },
  );
  const { begin } = system;
  const onShell = (made: DesktopShell): void => {
    if (shell === made) return;
    shell = made;
    begin(made);
    stopMusicNowPlaying?.();
    stopMusicNowPlaying = attachMusicNowPlaying(made, process.env, report);
  };
  window.render(<Session system={system} {...(haptics ? { haptics } : {})} onShell={onShell} />);
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, leave);
  // A new build is put in place from afar: the shell begins anew without a new session.
  if (again) process.once('SIGUSR2', restart);
} catch (error) {
  report(String(error));
  process.exitCode = 1;
  leave();
}
