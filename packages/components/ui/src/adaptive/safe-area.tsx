/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { AdaptiveEnvironment } from '@kgx/ir';
import { AdaptiveContext, useAdaptiveStore, useIsomorphicLayoutEffect } from './context.js';
import { AdaptiveStore } from './store.js';

export type SafeAreaEdge = 'top' | 'right' | 'bottom' | 'left';

function without(
  environment: AdaptiveEnvironment,
  edges: readonly SafeAreaEdge[],
): AdaptiveEnvironment {
  if (!edges.some((edge) => environment.safeArea[edge] > 0)) return environment;
  const safeArea = { ...environment.safeArea };
  for (const edge of edges) safeArea[edge] = 0;
  return { ...environment, safeArea };
}

/**
 * Content whose neighbour already keeps clear of these edges of the window: a sidebar takes the
 * left one, so the page beside it must not leave room for the camera a second time.
 */
export function SafeAreaTaken({
  edges,
  children,
}: {
  readonly edges: readonly SafeAreaEdge[];
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const parent = useAdaptiveStore();
  const names = edges.join(' ');
  const latest = React.useRef(edges);
  latest.current = edges;
  const [store] = React.useState(() => new AdaptiveStore(without(parent.get(), edges)));
  useIsomorphicLayoutEffect(() => {
    const sync = () => store.set(without(parent.get(), latest.current));
    sync();
    return parent.subscribe(sync);
  }, [names, parent, store]);
  return <AdaptiveContext.Provider value={store}>{children}</AdaptiveContext.Provider>;
}
