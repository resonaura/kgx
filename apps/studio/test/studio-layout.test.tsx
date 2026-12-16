/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom

import * as React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter, type RouterStorage } from '@kgx/ui';
import { createStudioRouter } from '../src/routes.js';
import { Studio } from '../src/studio.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mountStudio(): { readonly container: HTMLDivElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root;
  act(() => {
    root = createRoot(container);
    root.render(React.createElement(Studio));
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('Studio NavigationSplitView layout and theming', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('uses NavigationSplitView with a single sidebar, no right Inspector, bottom settings bar, and active theme on root', () => {
    const mounted = mountStudio();
    try {
      const splitView = mounted.container.querySelector('#studio-split-view');
      expect(splitView).not.toBeNull();
      const splitToggles = mounted.container.querySelectorAll(
        'button[aria-label="Toggle sidebar column"]',
      );
      expect(splitToggles.length).toBe(1);

      expect(mounted.container.querySelector('[aria-label="Theme Studio"]')).toBeNull();
      expect(mounted.container.querySelector('[aria-label="Inspector"]')).toBeNull();
      expect(mounted.container.querySelector('[aria-label="Theme settings"]')).toBeNull();
      // Renderer switcher lives inside NavigationSplitView's detail header
      expect(splitView!.querySelector('[aria-label="Renderer"]')).not.toBeNull();
      // SplitView sits flush inside the window without outer rounding, margin, or opaque root backing
      const splitEl = splitView as HTMLElement;
      expect(splitEl.style.borderTopLeftRadius ?? '').toBe('');
      expect(splitEl.style.margin ?? '').toBe('');
      expect(splitEl.style.backgroundColor ?? '').toBe('');

      // Left sidebar has pinned search header, no theme title, and tinted glassSidebar without self-blur
      const splitSidebar = splitView!.querySelector(
        '[data-slot="navigation-split-sidebar"]',
      ) as HTMLElement | null;
      expect(splitSidebar).not.toBeNull();
      expect(splitSidebar?.getAttribute('data-kgx-shader')).toBeNull();
      expect(splitSidebar?.style.backdropFilter ?? '').toBe('');
      expect(splitSidebar?.style.backgroundColor.length).toBeGreaterThan(0);
      const sidebarHeader = splitView!.querySelector(
        '[data-slot="navigation-split-sidebar-header"]',
      );
      expect(sidebarHeader).not.toBeNull();
      expect(
        sidebarHeader?.querySelector('input[placeholder="Filter components..."]'),
      ).not.toBeNull();
      expect(sidebarHeader?.textContent).not.toContain('Mizu');
      // Dedicated specimen page renders the component directly without an extra outer Card
      expect(mounted.container.querySelector('[data-kgx-kind="card"]')).toBeNull();
      // Single Studio sidebar only: no nested Sidebar <nav> panels
      expect(
        mounted.container.querySelectorAll(
          'nav[aria-label="Components"], nav[aria-label="Theme settings"]',
        ).length,
      ).toBe(0);

      const bottomBar = mounted.container.querySelector('[aria-label="Studio settings"]');
      expect(bottomBar).not.toBeNull();
      expect(bottomBar?.textContent).toContain('Theme');
      expect(bottomBar?.textContent).toContain('Icons');
      expect(bottomBar?.textContent).toContain('Appearance');
      expect(bottomBar?.textContent).toContain('Buttons');
      expect(bottomBar?.textContent).toContain('High contrast');
      expect(bottomBar?.textContent).toContain('Reduce transparency');
      expect(bottomBar?.textContent).toContain('Reduce motion');

      // Settings bar appears below NavigationSplitView in document order
      expect(
        Boolean(splitView!.compareDocumentPosition(bottomBar!) & Node.DOCUMENT_POSITION_FOLLOWING),
      ).toBe(true);

      // Root document CSS variables come from the active theme (initially Mizu dark)
      expect(document.documentElement.style.colorScheme).toBe('dark');
      const canvasVar = document.documentElement.style.getPropertyValue('--kgx-canvas').trim();
      expect(canvasVar.length).toBeGreaterThan(0);

      // NavigationSplitView collapse toggle animates the sidebar with a spring before unmounting
      const toggleBtn = splitToggles[0]!;
      expect(mounted.container.textContent).toContain('All categories grid');
      vi.useFakeTimers();
      try {
        act(() => {
          toggleBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        act(() => {
          vi.advanceTimersByTime(64);
        });
        const closingTrack = splitView!.querySelector(
          '[data-slot="navigation-split-sidebar-track"]',
        ) as HTMLElement | null;
        expect(closingTrack).not.toBeNull();
        expect(closingTrack?.getAttribute('aria-hidden')).toBe('true');
        const midWidth = Number.parseFloat(closingTrack?.style.width ?? '256');
        expect(midWidth).toBeGreaterThan(0);
        expect(midWidth).toBeLessThan(256);

        act(() => {
          vi.advanceTimersByTime(800);
        });
        expect(mounted.container.textContent).not.toContain('All categories grid');

        act(() => {
          toggleBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        act(() => {
          vi.advanceTimersByTime(64);
        });
        const openingTrack = splitView!.querySelector(
          '[data-slot="navigation-split-sidebar-track"]',
        ) as HTMLElement | null;
        expect(openingTrack).not.toBeNull();
        const openMidWidth = Number.parseFloat(openingTrack?.style.width ?? '0');
        expect(openMidWidth).toBeGreaterThan(0);
        expect(openMidWidth).toBeLessThan(256);

        act(() => {
          vi.advanceTimersByTime(800);
        });
        expect(mounted.container.textContent).toContain('All categories grid');
        expect(Number.parseFloat(openingTrack?.style.width ?? '0')).toBeCloseTo(256, 1);
      } finally {
        vi.useRealTimers();
      }
    } finally {
      mounted.unmount();
    }
  });

  it('hands over the entire Studio window to WasmFrame when switched to WASM', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    let root: Root;
    act(() => {
      root = createRoot(container);
      root.render(React.createElement(Studio));
    });
    try {
      const wasmButton = Array.from(container.querySelectorAll('[role="tab"], button')).find((el) =>
        el.textContent?.includes('KazumiGX · WASM'),
      );
      expect(wasmButton).toBeTruthy();

      // Before switching: WasmFrame is hidden
      const wasmFrameBefore = container.querySelector(
        '#kgx-studio-wasm-frame',
      ) as HTMLElement | null;
      expect(wasmFrameBefore?.hidden).toBe(true);
      expect(wasmFrameBefore?.style.display).toBe('none');

      act(() => {
        wasmButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      // After switching to WASM: full-window Studio DOM tree unmounts, #kgx-studio-wasm-frame is active,
      // and router preserves ?renderer=wasm in the URL and storage
      expect(container.querySelector('#studio-split-view')).toBeNull();
      expect(container.querySelector('[aria-label="Studio settings"]')).toBeNull();
      expect(container.querySelector('[aria-label="Theme Studio"]')).toBeNull();
      expect(window.location.search).toBe('?renderer=wasm');
      const wasmFrameAfter = container.querySelector(
        '#kgx-studio-wasm-frame',
      ) as HTMLElement | null;
      expect(wasmFrameAfter).not.toBeNull();
      expect(wasmFrameAfter?.hidden).toBe(false);
      expect(wasmFrameAfter?.style.display).not.toBe('none');
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });

  it('navigates between components and categories via KGX Router while preserving renderer mode', () => {
    const router = createStudioRouter({ mode: 'browser', initialRenderer: 'dom' });
    const container = document.createElement('div');
    document.body.appendChild(container);
    let root: Root;
    act(() => {
      root = createRoot(container);
      root.render(React.createElement(Studio, { router }));
    });
    try {
      expect(window.location.pathname).toBe('/');
      expect(window.location.search).toBe('?renderer=dom');

      // Click "Stack" in sidebar -> updates router pathname to /component/layout/Stack
      const stackBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Stack',
      );
      expect(stackBtn).toBeTruthy();
      act(() => {
        stackBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(window.location.pathname).toBe('/component/layout/Stack');
      expect(window.location.search).toBe('?renderer=dom');
      expect(container.querySelector('h1')?.textContent).toBe('Stack');

      // Click "Category Grid" -> updates router pathname to /category/layout
      const gridBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Category Grid'),
      );
      expect(gridBtn).toBeTruthy();
      act(() => {
        gridBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(window.location.pathname).toBe('/category/layout');
      expect(container.textContent).toContain('Open page');
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
      router.dispose();
    }
  });

  it('preserves route and renderer mode across restarts without a browser URL bar via RouterStorage', () => {
    const map = new Map<string, string>();
    const memoryStorage: RouterStorage = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
      removeItem: (k) => {
        map.delete(k);
      },
    };

    const firstHistory = createMemoryHistory({
      initialEntries: ['/'],
      storage: memoryStorage,
      storageKey: 'studio.native.router',
    });
    const firstRouter = createStudioRouter({
      history: firstHistory,
      storage: memoryStorage,
      initialRenderer: 'dom',
    });

    const firstContainer = document.createElement('div');
    document.body.appendChild(firstContainer);
    let root1: Root;
    act(() => {
      root1 = createRoot(firstContainer);
      root1.render(React.createElement(Studio, { router: firstRouter, storage: memoryStorage }));
    });
    try {
      const stackBtn = Array.from(firstContainer.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Stack',
      );
      act(() => {
        stackBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(firstRouter.location.pathname).toBe('/component/layout/Stack');

      const wasmButton = Array.from(firstContainer.querySelectorAll('[role="tab"], button')).find(
        (el) => el.textContent?.includes('KazumiGX · WASM'),
      );
      act(() => {
        wasmButton?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(firstRouter.getQuery('renderer')).toBe('wasm');
    } finally {
      act(() => {
        root1.unmount();
      });
      firstContainer.remove();
      firstRouter.dispose();
    }

    // Re-launch Studio in a headless/native host with persisted storage
    const restoredRouter = createStudioRouter({
      history: createMemoryHistory({
        initialEntries: ['/'],
        storage: memoryStorage,
        storageKey: 'studio.native.router',
      }),
      storage: memoryStorage,
    });
    expect(restoredRouter.location.pathname).toBe('/component/layout/Stack');
    expect(restoredRouter.getQuery('renderer')).toBe('wasm');

    const secondContainer = document.createElement('div');
    document.body.appendChild(secondContainer);
    let root2: Root;
    act(() => {
      root2 = createRoot(secondContainer);
      root2.render(React.createElement(Studio, { router: restoredRouter, storage: memoryStorage }));
    });
    try {
      const wasmFrame = secondContainer.querySelector(
        '#kgx-studio-wasm-frame',
      ) as HTMLElement | null;
      expect(wasmFrame?.hidden).toBe(false);
      expect(wasmFrame?.style.display).not.toBe('none');
      // Restored router still holds /component/layout/Stack & ?renderer=wasm
      const rawRouter = createRouter({
        history: createMemoryHistory({
          initialEntries: ['/'],
          storage: memoryStorage,
          storageKey: 'studio.native.router',
        }),
      });
      expect(rawRouter.location.pathname).toBe('/component/layout/Stack');
      expect(rawRouter.getQuery('renderer')).toBe('wasm');
      rawRouter.dispose();
    } finally {
      act(() => {
        root2.unmount();
      });
      secondContainer.remove();
      restoredRouter.dispose();
    }
  });
});
