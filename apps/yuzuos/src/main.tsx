/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { createCompositor, type CompositorRenderer } from '@kgx/compositor';
import { Desktop, WISHES, type DesktopShell, type ScreenLayout, type Wishes } from '@kgx/desktop';
import { openWindow, useWindowSize } from '@kgx/react';
import { KGX_CANVAS_HOST } from '@kgx/renderer-canvas/portable';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import { provideCanvas } from './host/canvas.js';
import { appIdOf } from './programs/names.js';
import { keyboardOf } from './services/keyboard.js';
import { openSystem, type System } from './system.js';

/** What a new person finds in the dock. */
const FIRST: Partial<Wishes> = {
  wallpaper: 'glide-ocean',
  wallpaperBehavior: 'automatic',
  dock: {
    ...WISHES.dock,
    apps: [
      'files',
      'notes',
      'weather',
      'calendar',
      'photos',
      'clock',
      'calculator',
      'fonts',
      'settings',
      'monitor',
    ].map(appIdOf),
  },
};

const report = (message: string): void => console.error(`yuzuos: ${message}`);

const CONTENT_HOST = { ...KGX_CONTENT_HOST, ...KGX_CANVAS_HOST };
provideCanvas();

function Session({
  system,
  onShell,
}: {
  readonly system: System;
  readonly onShell: (shell: DesktopShell) => void;
}) {
  const { width, height } = useWindowSize();
  const screens = React.useMemo<readonly ScreenLayout[]>(
    () => [{ id: 'KGX-1', frame: { x: 0, y: 0, width, height }, scale: 1 }],
    [width, height],
  );
  if (width === 0 || height === 0) return null;
  return (
    <KgxUiProvider contentHost={CONTENT_HOST} design={mizu}>
      <Desktop ports={system.ports} wishes={FIRST} screens={screens} onShell={onShell} />
    </KgxUiProvider>
  );
}

/** A window that fills the screen. Inside another desktop it is the nested session. */
const nested = process.argv.includes('--nested');
const window = openWindow(null, {
  title: 'YuzuOS',
  appId: 'com.kazumigx.yuzuos',
  width: 1280,
  height: 800,
  fullscreen: !nested,
});

const renderer: CompositorRenderer = window.renderer;
const compositor = createCompositor(renderer);
let shell: DesktopShell | undefined;
let system: System | undefined;

/** Saves the arrangement first: once the compositor is gone, so are the windows. */
const leave = (): void => {
  shell?.save();
  system?.stop();
  compositor.stop();
  window.close();
};

/** `bin/yuzuos` starts the shell again when it ends with this. */
const AGAIN = 75;
const again = process.env.YUZU_RESTARTS === '1';
// It says nothing to the programs of this shell.
delete process.env.YUZU_RESTARTS;
const restart = (): void => {
  process.exitCode = AGAIN;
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
  system = await openSystem({
    compositor,
    env: process.env,
    nested,
    leave,
    restart: again ? restart : undefined,
    copy: (text) => window.renderer.writeToClipboard(text),
    report,
  });
  const { begin } = system;
  const onShell = (made: DesktopShell): void => {
    if (shell === made) return;
    shell = made;
    begin(made);
  };
  window.render(<Session system={system} onShell={onShell} />);
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, leave);
} catch (error) {
  report(String(error));
  process.exitCode = 1;
  leave();
}
