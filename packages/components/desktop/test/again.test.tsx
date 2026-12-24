/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DesktopShell } from '../src/index.js';
import { createMemoryStore, MockDesktop } from '../src/mocks/index.js';
import { screen } from './fixtures/screen.js';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('has the settings of the person when the page is loaded again', () => {
  const store = createMemoryStore();
  const load = () => {
    let shell: DesktopShell | null = null;
    const frame = { x: 0, y: 0, width: 1280, height: 800 };
    const page = screen(
      <MockDesktop
        store={store}
        startMs={0}
        screens={[{ id: 'main', frame, scale: 1 }]}
        onReady={(made) => {
          shell = made;
        }}
      />,
    );
    const of = (): DesktopShell => {
      if (!shell) throw new Error('the desktop is not there');
      return shell;
    };
    return { page, of };
  };
  const first = load();
  act(() => first.of().wish({ accent: 'Green', icons: 'clear' }));
  act(() => void window.dispatchEvent(new Event('pagehide')));
  first.page.close();
  const second = load();
  expect(second.of().state().wishes).toMatchObject({ accent: 'Green', icons: 'clear' });
  second.page.close();
});
