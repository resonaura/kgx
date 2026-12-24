/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { UiContentHost } from '@kgx/host';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

export interface Screen {
  readonly root: HTMLElement;
  render(node: React.ReactNode): void;
  /** The element a person knows by this name. */
  named(name: string | RegExp, role?: string): HTMLElement;
  all(selector: string): readonly HTMLElement[];
  key(target: Element, key: string, init?: KeyboardEventInit): void;
  click(target: Element): void;
  menu(target: Element): void;
  /** The pointer comes over it. */
  enter(target: Element): void;
  pointer(target: Element, type: string, x: number, y: number, init?: PointerEventInit): void;
  close(): void;
}

export function screen(
  node: React.ReactNode,
  mode: 'dark' | 'light' = 'dark',
  contentHost: UiContentHost = DOM_HOST_ADAPTER,
): Screen {
  const root = document.createElement('div');
  document.body.append(root);
  const app = createRoot(root);
  const render = (next: React.ReactNode): void =>
    act(() =>
      app.render(
        <KgxUiProvider host={DOM_HOST_ADAPTER} contentHost={contentHost} design={mizu} mode={mode}>
          {next}
        </KgxUiProvider>,
      ),
    );
  render(node);
  const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
  const fire = (target: Element, event: Event): void =>
    act(() => {
      target.dispatchEvent(event);
    });
  return {
    root,
    render,
    all,
    named(name, role) {
      const found = all(role ? `[role="${role}"], ${role}` : '[aria-label], button').find((el) => {
        const label = el.getAttribute('aria-label') ?? el.textContent ?? '';
        return typeof name === 'string' ? label === name : name.test(label);
      });
      if (!found) throw new Error(`nothing is called ${String(name)}: ${document.body.innerHTML}`);
      return found;
    },
    key: (target, key, init) =>
      fire(target, new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })),
    click: (target) => act(() => (target instanceof HTMLElement ? target.click() : undefined)),
    enter: (target) => fire(target, new MouseEvent('mouseover', { bubbles: true })),
    menu: (target) =>
      fire(target, new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    pointer: (target, type, clientX, clientY, init) =>
      fire(
        target,
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: 'mouse',
          clientX,
          clientY,
          ...init,
        }),
      ),
    close() {
      act(() => app.unmount());
      root.remove();
      document.body.replaceChildren();
    },
  };
}
