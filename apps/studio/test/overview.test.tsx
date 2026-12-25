/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/// <reference types="node" />

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as React from 'react';
import { afterAll, describe, expect, it } from 'vitest';
import { createTestRoot, decodePixels, hasNativeTestRenderer } from '@kgx/react/testing';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import type { DesktopShell } from '@kgx/desktop';
import { MockDesktop } from '@kgx/desktop/mocks';
import { mizu } from '@kgx/theme-mizu';
import { addSpace, rowOf } from '@kgx/spaces';
import { KgxUiProvider } from '@kgx/ui';

const SIZE = { width: 1280, height: 800 };
const FRAMES = 40;
const TIMEOUT = 240_000;
const MIDDLE = { x: 40, y: 90, width: 1200, height: 590 };
const shots = mkdtempSync(join(process.env.KGX_SHOTS ?? tmpdir(), 'desktop-'));
afterAll(() => {
  if (process.env.KGX_SHOTS === undefined) rmSync(shots, { recursive: true, force: true });
});

/** The desktop on the engine itself, where a window that is not drawn is not seen by the DOM. */
async function desktop() {
  const root = createTestRoot(SIZE);
  const { renderer } = root;
  let made: DesktopShell | undefined;
  root.render(
    <KgxUiProvider design={mizu} mode="dark" contentHost={KGX_CONTENT_HOST}>
      <MockDesktop
        startMs={0}
        wishes={{ dark: true }}
        screens={[{ id: 'main', frame: { x: 0, y: 0, ...SIZE }, scale: 1 }]}
        onReady={(shell) => {
          made = shell;
        }}
      />
    </KgxUiProvider>,
  );
  const settle = async (ms = 700): Promise<void> => {
    // Motion takes short steps in long frames, so that a slow machine needs the frames as well.
    const end = Date.now() + ms;
    for (let frame = 0; Date.now() < end || frame < FRAMES; frame += 1) {
      renderer.flush();
      renderer.dispatchNativeEvents();
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
  };
  await settle(300);
  const shell = made;
  if (!shell) throw new Error('the desktop is not there');
  let count = 0;
  const shoot = (name: string) => {
    const file = join(shots, `${count++}-${name}.png`);
    renderer.captureScreenshot(file);
    return decodePixels(readFileSync(file));
  };
  /** How much of the middle of the screen two pictures do not share, from 0 to 1. */
  const change = (
    a: ReturnType<typeof shoot>,
    b: ReturnType<typeof shoot>,
    { x: left, y: top, width, height } = MIDDLE,
  ): number => {
    const scale = a.width / SIZE.width;
    let [other, all] = [0, 0];
    for (let y = top; y < top + height; y += height / 90) {
      for (let x = left; x < left + width; x += width / 160) {
        const at = (Math.round(y * scale) * a.width + Math.round(x * scale)) * 4;
        const parts = [0, 1, 2].map((part) => (a.data[at + part] ?? 0) - (b.data[at + part] ?? 0));
        all += 1;
        if (parts.some((part) => Math.abs(part) > 6)) other += 1;
      }
    }
    return other / all;
  };
  const view = async (next: 'desk' | 'overview' | 'app-windows' | 'launchpad') => {
    shell.set({ view: next });
    await settle();
  };
  return { root, renderer, shell, settle, shoot, change, view };
}

describe.skipIf(!hasNativeTestRenderer)('the desktop on the engine', () => {
  it(
    'shows its windows in every view and has them again after it',
    async () => {
      const { root, renderer, shell, settle, shoot, change, view } = await desktop();
      const bare = shoot('bare');
      await view('overview');
      const empty = shoot('overview-empty');
      await view('desk');

      shell.open('notes');
      await settle();
      shell.open('files');
      await settle(1000);
      const desk = shoot('desk');
      expect(change(bare, desk)).toBeGreaterThan(0.4);

      await view('overview');
      expect(change(empty, shoot('overview'))).toBeGreaterThan(0.25);
      renderer.simulateKeystrokes('escape');
      await settle();
      expect(shell.state().view).toBe('desk');
      expect(change(desk, shoot('desk-after-overview'))).toBeLessThan(0.03);

      await view('app-windows');
      expect(change(bare, shoot('app-windows'))).toBeGreaterThan(0.15);
      await view('launchpad');
      shoot('launchpad');
      await view('desk');
      expect(change(desk, shoot('desk-after-launchpad'))).toBeLessThan(0.03);
      root.unmount();
    },
    TIMEOUT,
  );

  it(
    'shows a window that was set to a side, put away or left on another desktop',
    async () => {
      const { root, shell, settle, shoot, change } = await desktop();
      const run = async (name: string): Promise<void> => {
        shell.command(name);
        await settle();
      };
      const bare = shoot('bare');
      shell.open('files');
      await settle(1000);
      const desk = shoot('files');

      await run('left');
      expect(change(bare, shoot('left'))).toBeGreaterThan(0.35);
      await run('back');
      expect(change(desk, shoot('back'))).toBeLessThan(0.03);

      await run('minimize');
      expect(change(bare, shoot('minimized'))).toBeLessThan(0.03);
      shell.open('files');
      await settle();
      expect(change(desk, shoot('from-the-dock'))).toBeLessThan(0.03);

      shell.act((state) => addSpace(state, rowOf(state, 'main')));
      await run('space-right');
      expect(change(bare, shoot('other-desktop'))).toBeLessThan(0.03);
      await run('space-left');
      expect(change(desk, shoot('first-desktop'))).toBeLessThan(0.03);
      root.unmount();
    },
    TIMEOUT,
  );

  it(
    'shows every desktop above, with its windows as they are',
    async () => {
      const { root, renderer, shell, settle, shoot, change, view } = await desktop();
      const strip = async (name: string) => {
        await view('overview');
        renderer.nativeSimulateMouseMove(640, 30);
        await settle();
        const shot = shoot(name);
        renderer.nativeSimulateMouseMove(640, 500);
        await view('desk');
        return shot;
      };
      shell.act((state) => addSpace(state, rowOf(state, 'main')));
      const empty = await strip('strip-empty');
      shell.open('notes');
      await settle(1000);
      const one = await strip('strip-first');
      shell.command('space-right');
      await settle();
      shell.open('calculator');
      await settle();
      // The first desktop is not on the screen now, and its window is not among the large ones.
      const both = await strip('strip-both');
      const [left, right] = [484, 649].map((x) => ({ x: x + 4, y: 20, width: 139, height: 84 }));
      expect(change(empty, one, left)).toBeGreaterThan(0.4);
      expect(change(empty, one, right)).toBeLessThan(0.02);
      expect(change(one, both, left)).toBeLessThan(0.1);
      expect(change(one, both, right)).toBeGreaterThan(0.03);
      root.unmount();
    },
    TIMEOUT,
  );

  it(
    'shows the whole of a window that lies past an edge of the screen',
    async () => {
      const { root, shell, settle, shoot, change, view } = await desktop();
      shell.open('notes');
      await settle(1000);
      const id = shell.state().desktop.focused;
      if (id === null) throw new Error('no window has the focus');
      const put = (x: number, y: number) =>
        shell.act((state) => {
          const window = state.windows[id];
          if (!window) return state;
          const rect = { ...window.rect, x, y };
          return { ...state, windows: { ...state.windows, [id]: { ...window, rect } } };
        });
      put(200, 60);
      await view('overview');
      const whole = shoot('edge-none');
      for (const [edge, x, y] of [
        ['right', 900, 60],
        ['left', -600, 60],
        ['top', 200, -300],
        ['bottom', 200, 600],
      ] as const) {
        await view('desk');
        put(x, y);
        await settle();
        await view('overview');
        expect(change(whole, shoot(`edge-${edge}`)), edge).toBeLessThan(0.03);
      }
      root.unmount();
    },
    TIMEOUT,
  );
});
