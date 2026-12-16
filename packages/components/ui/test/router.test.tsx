/* SPDX-License-Identifier: Apache-2.0. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BrowserRouterHistory,
  createBrowserHistory,
  createMemoryHistory,
  createPlatformHistory,
  createRouter,
  KgxUiProvider,
  matchRoutePath,
  parseLocationInput,
  Route,
  RouterLink,
  RouterOutlet,
  RouterProvider,
  Routes,
  Text,
  useLocation,
  useParams,
  useSearchParams,
  type AsyncRouterStorage,
  type RouterStorage,
} from '../src/index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mount(element: React.ReactElement): {
  readonly container: HTMLDivElement;
  unmount: () => void;
} {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root;
  act(() => {
    root = createRoot(container);
    root.render(element);
  });
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function createMapStorage(): RouterStorage & { readonly map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('KGX cross-platform Router', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('parses deep links, relative paths, and ranks exact vs parameterized vs wildcard routes', () => {
    expect(parseLocationInput('kgx://studio/component/layout/Box?renderer=wasm#top')).toEqual({
      pathname: '/component/layout/Box',
      search: '?renderer=wasm',
      hash: '#top',
    });
    expect(parseLocationInput('?renderer=dom', '/category/inputs')).toEqual({
      pathname: '/category/inputs',
      search: '?renderer=dom',
      hash: '',
    });
    expect(parseLocationInput('../data/Agenda', '/component/layout/Box')).toEqual({
      pathname: '/component/data/Agenda',
      search: '',
      hash: '',
    });

    const exact = matchRoutePath('/component/layout/Box', '/component/layout/Box');
    const param = matchRoutePath('/component/:categoryId/:name', '/component/layout/Box');
    const wild = matchRoutePath('/component/*', '/component/layout/Box');
    expect(exact).not.toBeNull();
    expect(param?.params).toEqual({ categoryId: 'layout', name: 'Box' });
    expect(wild?.params).toEqual({ '*': 'layout/Box' });
    expect(exact!.score).toBeGreaterThan(param!.score);
    expect(param!.score).toBeGreaterThan(wild!.score);
  });

  it('persists and restores history stack and query state across restarts without a browser URL bar', () => {
    const storage = createMapStorage();
    const firstHistory = createMemoryHistory({
      initialEntries: ['/'],
      storage,
      storageKey: 'test.router.v1',
    });
    const firstRouter = createRouter({ history: firstHistory });

    firstRouter.navigate('/component/data/Agenda?renderer=wasm');
    firstRouter.navigate('/category/inputs', { keepQuery: true });
    firstRouter.back();
    expect(firstRouter.location.pathname).toBe('/component/data/Agenda');
    expect(firstRouter.getQuery('renderer')).toBe('wasm');
    expect(firstRouter.canGoBack).toBe(true);
    expect(firstRouter.canGoForward).toBe(true);
    firstRouter.dispose();

    // Simulate cold relaunch on desktop native or mobile without URL bar
    const restoredHistory = createMemoryHistory({
      initialEntries: ['/'],
      storage,
      storageKey: 'test.router.v1',
    });
    const restoredRouter = createRouter({ history: restoredHistory });
    expect(restoredRouter.location.pathname).toBe('/component/data/Agenda');
    expect(restoredRouter.getQuery('renderer')).toBe('wasm');
    expect(restoredRouter.canGoBack).toBe(true);
    expect(restoredRouter.canGoForward).toBe(true);
    restoredRouter.forward();
    expect(restoredRouter.location.pathname).toBe('/category/inputs');
    restoredRouter.dispose();
  });

  it('supports AsyncRouterStorage hydration without clobbering user navigation', async () => {
    let resolveStored!: (value: string | null) => void;
    const asyncStorage: AsyncRouterStorage = {
      getItem: () =>
        new Promise((resolve) => {
          resolveStored = resolve;
        }),
      setItem: async () => undefined,
    };

    const history = createMemoryHistory({
      initialEntries: ['/'],
      storage: asyncStorage,
      storageKey: 'async.router.v1',
    });
    const router = createRouter({ history });
    expect(router.location.pathname).toBe('/');

    resolveStored(
      JSON.stringify({
        version: 1,
        index: 0,
        entries: [
          {
            pathname: '/component/feedback/Progress',
            search: '?renderer=wasm',
            hash: '',
            key: 'k1',
          },
        ],
      }),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(router.location.pathname).toBe('/component/feedback/Progress');
    expect(router.getQuery('renderer')).toBe('wasm');
    router.dispose();
  });

  it('syncs BrowserRouterHistory with pushState, replaceState, and popstate', () => {
    const history = createBrowserHistory();
    expect(history).toBeInstanceOf(BrowserRouterHistory);
    const router = createRouter({ history });

    router.navigate('/component/layout/Stack?renderer=wasm');
    expect(window.location.pathname).toBe('/component/layout/Stack');
    expect(window.location.search).toBe('?renderer=wasm');

    router.setQuery({ renderer: 'dom' }, { replace: true });
    expect(window.location.search).toBe('?renderer=dom');

    window.history.replaceState(null, '', '/category/feedback?renderer=wasm');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(router.location.pathname).toBe('/category/feedback');
    expect(router.getQuery('renderer')).toBe('wasm');

    const autoBrowser = createPlatformHistory();
    expect(autoBrowser).toBeInstanceOf(BrowserRouterHistory);
    autoBrowser.dispose();
    router.dispose();
  });

  it('renders Routes, nested RouterOutlet, RouterLink, useParams, and useSearchParams through KgxUiProvider', () => {
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/category/inputs?renderer=wasm'] }),
    });

    function CategoryLayout() {
      const { categoryId } = useParams<{ categoryId: string }>();
      const [search] = useSearchParams();
      return (
        <div>
          <Text>{`Cat:${categoryId}|Renderer:${search.renderer}`}</Text>
          <RouterOutlet />
        </div>
      );
    }

    function ComponentDetail() {
      const { name } = useParams<{ name: string }>();
      const location = useLocation();
      const [, setSearch] = useSearchParams();
      return (
        <div>
          <Text>{`Comp:${name}|Path:${location.pathname}`}</Text>
          <RouterLink to="/category/inputs" keepQuery>
            <Text>Go Overview</Text>
          </RouterLink>
          <button type="button" onClick={() => setSearch({ renderer: 'dom' }, { replace: true })}>
            ToggleDOM
          </button>
        </div>
      );
    }

    const mounted = mount(
      <KgxUiProvider mode="dark" router={router}>
        <Routes fallback={<Text>404</Text>}>
          <Route path="/category/:categoryId" element={<CategoryLayout />}>
            <Route index element={<Text>Grid</Text>} />
            <Route path="item/:name" element={<ComponentDetail />} />
          </Route>
        </Routes>
      </KgxUiProvider>,
    );

    try {
      expect(mounted.container.textContent).toContain('Cat:inputs|Renderer:wasm');
      expect(mounted.container.textContent).toContain('Grid');

      act(() => {
        router.navigate('/category/inputs/item/TextField', { keepQuery: true });
      });
      expect(mounted.container.textContent).toContain(
        'Comp:TextField|Path:/category/inputs/item/TextField',
      );
      expect(mounted.container.textContent).toContain('Renderer:wasm');

      const toggleBtn = Array.from(mounted.container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('ToggleDOM'),
      );
      act(() => {
        toggleBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(mounted.container.textContent).toContain('Renderer:dom');

      const linkBtn = Array.from(
        mounted.container.querySelectorAll('[role="button"], button'),
      ).find((b) => b.textContent?.includes('Go Overview'));
      act(() => {
        linkBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });
      expect(mounted.container.textContent).toContain('Grid');
      expect(mounted.container.textContent).toContain('Renderer:dom');
    } finally {
      mounted.unmount();
      router.dispose();
    }
  });

  it('can also mount RouterProvider standalone outside KgxUiProvider', () => {
    const router = createRouter({
      history: createMemoryHistory({ initialEntries: ['/hello'] }),
    });
    const mounted = mount(
      <RouterProvider router={router}>
        <Routes>
          <Route path="/hello" element={<span>Hello Standalone</span>} />
        </Routes>
      </RouterProvider>,
    );
    expect(mounted.container.textContent).toContain('Hello Standalone');
    mounted.unmount();
    router.dispose();
  });
});
