/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Studio routes and renderer-mode persistence across URL-bar browsers and headless/native hosts.
 */

import {
  createPlatformHistory,
  createRouter,
  getDefaultWebStorage,
  type AnyRouterStorage,
  type KgxRouter,
  type RouteTo,
  type RouterHistory,
} from '@kgx/ui';

export type Renderer = 'dom' | 'wasm';

export const STUDIO_ROUTER_STORAGE_KEY = 'kgx.studio.router.v1';
export const STUDIO_RENDERER_STORAGE_KEY = 'kgx.studio.renderer.v1';
export const STUDIO_RENDERER_PARAM = 'renderer';

export const STUDIO_ROUTES = {
  home: '/',
  overview: '/overview',
  category: '/category/:categoryId',
  component: '/component/:categoryId/:componentName',
} as const;

export function studioOverviewPath(): string {
  return STUDIO_ROUTES.overview;
}

export function studioCategoryPath(categoryId: string): string {
  return `/category/${encodeURIComponent(categoryId)}`;
}

export function studioComponentPath(categoryId: string, componentName: string): string {
  return `/component/${encodeURIComponent(categoryId)}/${encodeURIComponent(componentName)}`;
}

export function parseRendererMode(value: string | null | undefined): Renderer | undefined {
  if (value === 'wasm' || value === 'dom') return value;
  return undefined;
}

function readSyncStorage(storage: AnyRouterStorage | undefined, key: string): string | null {
  if (!storage) return null;
  try {
    const res = storage.getItem(key);
    return typeof res === 'string' ? res : null;
  } catch {
    return null;
  }
}

export function writePersistedRenderer(
  storage: AnyRouterStorage | undefined,
  renderer: Renderer,
  key = STUDIO_RENDERER_STORAGE_KEY,
): void {
  if (!storage) return;
  try {
    const res = storage.setItem(key, renderer);
    if (res && typeof res === 'object' && 'catch' in res && typeof res.catch === 'function') {
      res.catch(() => undefined);
    }
  } catch {
    // Ignore storage quota / sandbox errors.
  }
}

export interface StudioRouterOptions {
  readonly initialRenderer?: Renderer;
  readonly initialLocation?: RouteTo;
  readonly mode?: 'auto' | 'browser' | 'hash' | 'memory';
  readonly history?: RouterHistory;
  readonly storage?: AnyRouterStorage | null;
  readonly storageKey?: string;
  readonly rendererStorageKey?: string;
}

/**
 * Builds Studio's `KgxRouter` using URL-bar history in web browsers and persisted memory history
 * everywhere else (native desktop, Electron `file://`, mobile, or tests), seeding the saved or
 * initial `renderer` query parameter so it survives across route switches and restarts.
 */
export function createStudioRouter(options: StudioRouterOptions = {}): KgxRouter {
  const storage =
    options.storage === null ? undefined : (options.storage ?? getDefaultWebStorage());
  const storageKey = options.storageKey ?? STUDIO_ROUTER_STORAGE_KEY;
  const rendererStorageKey = options.rendererStorageKey ?? STUDIO_RENDERER_STORAGE_KEY;

  const history =
    options.history ??
    createPlatformHistory({
      mode: options.mode ?? (options.initialLocation !== undefined ? 'memory' : 'auto'),
      initialEntries: options.initialLocation !== undefined ? [options.initialLocation] : ['/'],
      storage: options.storage,
      storageKey,
    });

  const router = createRouter({ history });
  const queryRenderer = parseRendererMode(router.getQuery(STUDIO_RENDERER_PARAM));
  const savedRenderer = parseRendererMode(readSyncStorage(storage, rendererStorageKey));
  const effectiveRenderer = queryRenderer ?? options.initialRenderer ?? savedRenderer;

  if (effectiveRenderer && queryRenderer !== effectiveRenderer) {
    router.setQuery({ [STUDIO_RENDERER_PARAM]: effectiveRenderer }, { replace: true });
  }

  return router;
}
