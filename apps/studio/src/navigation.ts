/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Router-driven Studio preview navigation state shared across DOM and WASM hosts.
 */

import { useMemo, useState, useSyncExternalStore } from 'react';
import {
  createMemoryHistory,
  createRouter,
  matchRoutePath,
  useOptionalRouter,
  type KgxRouter,
} from '@kgx/ui';
import { studioCategories, type Category, type Specimen } from './gallery/index.js';
import {
  STUDIO_ROUTES,
  studioCategoryPath,
  studioComponentPath,
  studioOverviewPath,
} from './routes.js';

export type Variant = 'plain' | 'glass' | 'filled';

export const OVERVIEW = 'overview';

export interface IndexedSpecimen {
  readonly key: string;
  readonly category: Category;
  readonly specimen: Specimen;
}

export interface PreviewNavigationState {
  readonly name: string;
  readonly router: KgxRouter;
  readonly pathname: string;
  readonly allCategories: readonly Category[];
  readonly visibleCategories: readonly Category[];
  readonly flat: readonly IndexedSpecimen[];
  readonly query: string;
  readonly setQuery: (query: string) => void;
  readonly selectedKey: string;
  readonly selectKey: (key: string) => void;
  readonly activeCatId: string;
  readonly activeIndex: number;
  readonly activeEntry: IndexedSpecimen | undefined;
  readonly showCategoryOverview: (categoryId: string) => void;
  readonly navigateBy: (delta: -1 | 1) => void;
  readonly goHome: () => void;
}

export function usePreviewNavigation(name: string, variant: Variant): PreviewNavigationState {
  const contextRouter = useOptionalRouter();
  const [fallbackRouter] = useState<KgxRouter | null>(() =>
    contextRouter
      ? null
      : createRouter({ history: createMemoryHistory({ initialEntries: ['/'] }) }),
  );
  const router = contextRouter ?? fallbackRouter!;
  const location = useSyncExternalStore(
    (onStoreChange) => router.subscribe(onStoreChange),
    () => router.location,
    () => router.location,
  );

  const allCategories = studioCategories(variant);
  const [query, setQuery] = useState('');

  const flat = useMemo<readonly IndexedSpecimen[]>(
    () =>
      allCategories.flatMap((category) =>
        category.specimens.map((specimen) => ({
          key: `${category.id}::${specimen.name}`,
          category,
          specimen,
        })),
      ),
    [allCategories],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const visibleCategories = useMemo(() => {
    if (!normalizedQuery) return allCategories;
    return allCategories
      .map((cat) => ({
        ...cat,
        specimens: cat.specimens.filter(
          (s) =>
            s.name.toLowerCase().includes(normalizedQuery) ||
            cat.title.toLowerCase().includes(normalizedQuery),
        ),
      }))
      .filter((cat) => cat.specimens.length > 0);
  }, [allCategories, normalizedQuery]);

  const resolvedRoute = useMemo(() => {
    const componentMatch = matchRoutePath(STUDIO_ROUTES.component, location.pathname);
    if (componentMatch) {
      const catId = componentMatch.params.categoryId ?? '';
      const compName = componentMatch.params.componentName ?? '';
      const idx = flat.findIndex(
        (entry) => entry.category.id === catId && entry.specimen.name === compName,
      );
      if (idx >= 0) {
        const entry = flat[idx]!;
        return {
          selectedKey: entry.key,
          activeCatId: entry.category.id,
          activeIndex: idx,
          activeEntry: entry,
        };
      }
      return {
        selectedKey: '__not_found__',
        activeCatId: catId || OVERVIEW,
        activeIndex: -1,
        activeEntry: undefined,
      };
    }

    const categoryMatch = matchRoutePath(STUDIO_ROUTES.category, location.pathname);
    if (categoryMatch) {
      return {
        selectedKey: OVERVIEW,
        activeCatId: categoryMatch.params.categoryId ?? OVERVIEW,
        activeIndex: -1,
        activeEntry: undefined,
      };
    }

    if (matchRoutePath(STUDIO_ROUTES.overview, location.pathname)) {
      return {
        selectedKey: OVERVIEW,
        activeCatId: OVERVIEW,
        activeIndex: -1,
        activeEntry: undefined,
      };
    }

    if (matchRoutePath(STUDIO_ROUTES.home, location.pathname)) {
      const first = flat[0];
      return {
        selectedKey: first?.key ?? OVERVIEW,
        activeCatId: first?.category.id ?? OVERVIEW,
        activeIndex: first ? 0 : -1,
        activeEntry: first,
      };
    }

    return {
      selectedKey: '__not_found__',
      activeCatId: OVERVIEW,
      activeIndex: -1,
      activeEntry: undefined,
    };
  }, [flat, location.pathname]);

  const { selectedKey, activeCatId, activeIndex, activeEntry } = resolvedRoute;

  const selectKey = (next: string) => {
    if (next === OVERVIEW) {
      router.navigate(studioOverviewPath(), { keepQuery: true });
      return;
    }
    const match = flat.find((f) => f.key === next);
    if (match) {
      router.navigate(studioComponentPath(match.category.id, match.specimen.name), {
        keepQuery: true,
      });
    }
  };

  const showCategoryOverview = (categoryId: string) => {
    const path = categoryId === OVERVIEW ? studioOverviewPath() : studioCategoryPath(categoryId);
    router.navigate(path, { keepQuery: true });
  };

  const navigateBy = (delta: -1 | 1) => {
    const next = flat[activeIndex + delta];
    if (next) {
      router.navigate(studioComponentPath(next.category.id, next.specimen.name), {
        keepQuery: true,
      });
    }
  };

  const goHome = () => {
    router.navigate(STUDIO_ROUTES.home, { keepQuery: true });
  };

  return {
    name,
    router,
    pathname: location.pathname,
    allCategories,
    visibleCategories,
    flat,
    query,
    setQuery,
    selectedKey,
    selectKey,
    activeCatId,
    activeIndex,
    activeEntry,
    showCategoryOverview,
    navigateBy,
    goHome,
  };
}
