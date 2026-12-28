// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { DOM_HOST_ADAPTER } from '@kgx/renderer-dom';
import { ActionMenu, KgxUiProvider, type MenuEntry } from '../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
  document.body.replaceChildren();
  vi.useRealTimers();
});

async function mountMenu(
  items: readonly MenuEntry[],
  opts?: {
    reducedMotion?: boolean;
    defaultOpen?: boolean;
    placement?: 'top' | 'bottom' | 'left' | 'right';
  },
) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <KgxUiProvider
        design={mizu}
        mode="dark"
        host={DOM_HOST_ADAPTER}
        viewport={{ width: 1280, height: 800, reducedMotion: opts?.reducedMotion ?? true }}
      >
        <ActionMenu
          aria-label="Actions"
          items={items}
          placement={opts?.placement}
          defaultOpen={opts?.defaultOpen ?? true}
        />
      </KgxUiProvider>,
    );
  });
  cleanups.push(() => act(() => root.unmount()));
  return host;
}

describe('ActionMenu nested sub-popovers, highlights, and motion', () => {
  it('keeps parent menu mounted beside nested portaled submenu and selects child on pointerdown + click', async () => {
    const onSelect = vi.fn();
    await mountMenu([
      { label: 'Rename' },
      {
        label: 'Share',
        submenu: [{ label: 'Copy Link', onSelect }],
      },
    ]);

    const shareBtn = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) =>
      el.textContent?.includes('Share'),
    );
    expect(shareBtn).toBeDefined();
    await act(async () => {
      shareBtn?.click();
    });

    const menus = [...document.querySelectorAll('[role="menu"]')];
    expect(menus.length).toBe(2);
    expect(document.body.textContent).toContain('Rename');
    expect(document.body.textContent).toContain('Copy Link');
    expect(document.body.textContent).not.toContain('Back');

    const copyBtn = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) =>
      el.textContent?.includes('Copy Link'),
    );
    expect(copyBtn).toBeDefined();

    // Dispatch pointerdown inside the portaled submenu before click — parent must NOT dismiss early.
    await act(async () => {
      copyBtn?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      copyBtn?.click();
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll('[role="menu"]').length).toBe(0);
  });

  it('closes parent menu on pointerdown outside both parent and nested submenu', async () => {
    await mountMenu([{ label: 'Open', submenu: [{ label: 'In Tab' }] }]);
    const openBtn = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) =>
      el.textContent?.includes('Open'),
    );
    await act(async () => openBtn?.click());
    expect(document.querySelectorAll('[role="menu"]').length).toBe(2);

    await act(async () => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(document.querySelectorAll('[role="menu"]').length).toBe(0);
  });

  it('highlights active item with accent fill and omits filter blur under reducedMotion', async () => {
    await mountMenu([{ label: 'First' }, { label: 'Second' }], { reducedMotion: true });
    const first = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) =>
      el.textContent?.includes('First'),
    );
    const parentMenu = document.querySelector<HTMLElement>('[role="menu"]');
    expect(first).toBeDefined();
    expect(parentMenu).toBeDefined();

    await act(async () => {
      parentMenu?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });

    expect(first?.style.backgroundColor).not.toBe('');
    expect(first?.style.backgroundColor).not.toBe('transparent');
    expect(first?.style.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');

    const popover = document.querySelector<HTMLElement>('[data-kgx-kind="popover"]');
    expect(popover?.style.filter ?? '').toBe('');
    expect(popover?.style.transformOrigin).toBeTruthy();
  });

  it('marks popover data-closing with motion blur during exit animation', async () => {
    const frames: FrameRequestCallback[] = [];
    const origRaf = globalThis.requestAnimationFrame;
    const origCancel = globalThis.cancelAnimationFrame;
    let nextId = 1;
    globalThis.requestAnimationFrame = (cb) => {
      frames.push(cb);
      return nextId++;
    };
    globalThis.cancelAnimationFrame = () => undefined;
    try {
      await mountMenu([{ label: 'Close Me' }], { reducedMotion: false });
      const item = document.querySelector<HTMLElement>('[role="menuitem"]');
      expect(item).toBeDefined();

      await act(async () => {
        item?.click();
      });
      // Still mounted in exit animation with data-closing="true".
      const closingPopover = document.querySelector<HTMLElement>('[data-kgx-kind="popover"]');
      expect(closingPopover).not.toBeNull();
      expect(closingPopover?.getAttribute('data-closing')).toBe('true');

      // Advance one animation frame — progress drops below 1 so motion blur activates.
      await act(async () => {
        const queued = frames.splice(0);
        const now = performance.now() + 16;
        for (const cb of queued) cb(now);
      });
      const animatingPopover = document.querySelector<HTMLElement>('[data-kgx-kind="popover"]');
      expect(animatingPopover?.style.filter).toMatch(/^blur\(.+px\)$/);
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancel;
    }
  });

  it('forwards placement prop and starts initial open presence at opacity 0 without flashing', async () => {
    const origRaf = globalThis.requestAnimationFrame;
    const origCancel = globalThis.cancelAnimationFrame;
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(400, 680, 60, 40));
    globalThis.requestAnimationFrame = () => 1;
    globalThis.cancelAnimationFrame = () => undefined;
    try {
      await mountMenu([{ label: 'Top Action' }], {
        reducedMotion: false,
        defaultOpen: true,
        placement: 'top',
      });
      const popover = document.querySelector<HTMLElement>('[data-kgx-kind="popover"]');
      expect(popover).not.toBeNull();
      expect(popover?.getAttribute('data-placement')).toBe('top');
      expect(popover?.style.opacity).toBe('0');
    } finally {
      rectSpy.mockRestore();
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancel;
    }
  });
});
