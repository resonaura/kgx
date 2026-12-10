/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { DOM_HOST_ADAPTER, HausUiProvider } from '../support/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

/** Mounts `node` under the DOM host in a happy-dom document. */
export function mount(node: React.ReactElement) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const wrap = (child: React.ReactElement) => (
    <HausUiProvider mode="dark" host={DOM_HOST_ADAPTER}>
      {child}
    </HausUiProvider>
  );
  act(() => root.render(wrap(node)));
  return {
    container,
    rerender: (next: React.ReactElement) => act(() => root.render(wrap(next))),
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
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
