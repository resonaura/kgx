/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { LockScreenController, LOCK, type DesktopShell } from '../../src/index.js';
import { MockDesktop, WebPlatformLockAdapter } from '../../src/mocks/index.js';
import { screen, type Screen } from '../fixtures/screen.js';

let page: Screen;
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  page?.close();
  vi.useRealTimers();
});

it('captures a printable key once, hides the desktop, and exposes one login across two displays', async () => {
  const platform = new WebPlatformLockAdapter({ getItem: () => null, setItem: vi.fn() });
  const controller = new LockScreenController(platform);
  let shell: DesktopShell | undefined;
  const frame = { x: 0, y: 0, width: 840, height: 700 };
  page = screen(
    <MockDesktop
      webLock={controller}
      startMs={0}
      onReady={(made) => {
        shell = made;
      }}
      wishes={{ lock: { ...LOCK, reducedMotion: true, opaque: true } }}
      onEnd={(how) => {
        if (how === 'lock') controller.lock();
      }}
      screens={[
        { id: 'primary', frame, scale: 1 },
        { id: 'extra', frame: { ...frame, x: 840 }, scale: 1 },
      ]}
    />,
  );
  expect(page.all('[data-kgx-kind="lock-screen"]')).toHaveLength(2);
  expect(page.all('[data-material="Solid"]')).toHaveLength(2);
  page.key(document.body, 'я');
  const input = document.querySelector<HTMLInputElement>('input[type=password]');
  expect(input?.value).toBe('я');
  expect(document.activeElement).toBe(input);
  expect(page.all('input[type=password]')).toHaveLength(1);
  page.key(document.body, 'Escape');
  expect(controller.state().phase).toBe('LOCKED_IDLE');
  page.key(document.body, 'y');
  await act(async () => {
    controller.submit('yuzu');
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(page.all('[data-kgx-kind="lock-screen"]')).toHaveLength(0);
  page.click(page.named('YuzuOS'));
  expect(document.body.textContent).toContain('Shut Down…');
  act(() => shell?.command('lock'));
  expect(page.all('[data-kgx-kind="lock-screen"]')).toHaveLength(2);
  // Menus are drawn above everything, so none may stay over the lock screen for even a moment.
  expect(document.body.textContent).not.toContain('Shut Down…');
});
