/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach } from 'vitest';
import { DOM_HOST_ADAPTER, KgxUiProvider } from '../support/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

/**
 * Roots still mounted when a test ends are unmounted after it, so no React work is left
 * scheduled when the test file's DOM environment is torn down.
 */
const mounted = new Set<() => void>();
afterEach(() => {
  for (const unmount of mounted) unmount();
});

/** Mounts `node` under the DOM host in a happy-dom document. */
export function mount(node: React.ReactElement) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const wrap = (child: React.ReactElement) => (
    <KgxUiProvider mode="dark" host={DOM_HOST_ADAPTER}>
      {child}
    </KgxUiProvider>
  );
  act(() => root.render(wrap(node)));
  const unmount = () => {
    if (!mounted.delete(unmount)) return;
    act(() => root.unmount());
    container.remove();
  };
  mounted.add(unmount);
  return {
    container,
    rerender: (next: React.ReactElement) => act(() => root.render(wrap(next))),
    unmount,
  };
}

export const key = (target: Element, name: string) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  });

/** Settles pending promises and one animation frame inside `act`. */
export const settle = () =>
  act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

/** happy-dom's `prefers-reduced-motion` answer. */
export function setReducedMotion(reduce: boolean) {
  const api: unknown = Reflect.get(window, 'happyDOM');
  const settings: unknown = typeof api === 'object' && api ? Reflect.get(api, 'settings') : null;
  const device: unknown =
    typeof settings === 'object' && settings ? Reflect.get(settings, 'device') : null;
  if (typeof device !== 'object' || !device) throw new Error('happy-dom settings unavailable');
  Reflect.set(device, 'prefersReducedMotion', reduce ? 'reduce' : 'no-preference');
}
