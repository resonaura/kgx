/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { parseSearch, type RouteTo, type RouterLocation } from './location.js';
import { createRouter, type KgxRouter, type RouterNavigateOptions } from './router.js';

const RouterContext = React.createContext<KgxRouter | null>(null);

/**
 * Provides a shared `KgxRouter` instance across DOM, WASM, native desktop, and mobile trees.
 * If omitted, consumers can pass `router` once at `KgxUiProvider` or mount `RouterProvider` explicitly.
 */
export function RouterProvider({
  router,
  children,
}: {
  readonly router?: KgxRouter;
  readonly children: React.ReactNode;
}): React.ReactElement {
  const [fallbackRouter] = React.useState<KgxRouter | null>(() => (router ? null : createRouter()));
  const activeRouter = router ?? fallbackRouter!;
  return <RouterContext.Provider value={activeRouter}>{children}</RouterContext.Provider>;
}

/** Returns the active `KgxRouter` if mounted inside a provider, or `null` otherwise. */
export function useOptionalRouter(): KgxRouter | null {
  return React.useContext(RouterContext);
}

/** Returns the active `KgxRouter`, throwing an explicit error when called outside a `RouterProvider`. */
export function useRouter(): KgxRouter {
  const router = React.useContext(RouterContext);
  if (!router) {
    throw new Error(
      'useRouter() requires a <RouterProvider> or <KgxUiProvider router={...}> ancestor.',
    );
  }
  return router;
}

/** Subscribes to the router's active `RouterLocation` via `useSyncExternalStore`. */
export function useLocation(): RouterLocation {
  const router = useRouter();
  return React.useSyncExternalStore(
    (onStoreChange) => router.subscribe(onStoreChange),
    () => router.location,
    () => router.location,
  );
}

/** Returns a stable `navigate(to, options?)` callback bound to the active `KgxRouter`. */
export function useNavigate(): (to: RouteTo, options?: RouterNavigateOptions) => void {
  const router = useRouter();
  return React.useCallback(
    (to: RouteTo, options?: RouterNavigateOptions) => {
      router.navigate(to, options);
    },
    [router],
  );
}

/** Reads parsed query parameters and updates them cleanly while preserving the active pathname. */
export function useSearchParams(): readonly [
  Readonly<Record<string, string>>,
  (
    patch: Readonly<Record<string, string | null | undefined>>,
    options?: Omit<RouterNavigateOptions, 'keepQuery'>,
  ) => void,
] {
  const router = useRouter();
  const location = useLocation();
  const params = React.useMemo(() => parseSearch(location.search), [location.search]);
  const setParams = React.useCallback(
    (
      patch: Readonly<Record<string, string | null | undefined>>,
      options?: Omit<RouterNavigateOptions, 'keepQuery'>,
    ) => {
      router.setQuery(patch, options);
    },
    [router],
  );
  return [params, setParams] as const;
}
