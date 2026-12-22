/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { ViewportMetrics } from '@kgx/ir';
import { BROWSER_ADAPTIVE_SOURCE, nextViewportMetrics, readViewportMetrics } from './browser.js';
import { isSource } from './context.js';
import type { AdaptiveFacts, AdaptiveSource } from './store.js';

/** The window as renderers see it, taken from a platform source where there is no browser. */
function fromSource(source: AdaptiveSource, current: ViewportMetrics): ViewportMetrics {
  const facts = source.get();
  const next: ViewportMetrics = {
    width: facts.window?.width ?? current.width,
    height: facts.window?.height ?? current.height,
    dpr: facts.density ?? current.dpr,
    reducedMotion: facts.reducedMotion ?? current.reducedMotion,
    reducedTransparency: facts.reducedTransparency ?? current.reducedTransparency,
    highContrast: facts.highContrast ?? current.highContrast,
  };
  const keys = Object.keys(next) as (keyof ViewportMetrics)[];
  return keys.every((key) => current[key] === next[key]) ? current : next;
}

export function useProviderViewport(
  readDom: boolean,
  adaptive: AdaptiveSource | AdaptiveFacts | undefined,
): ViewportMetrics {
  const source = !readDom && isSource(adaptive) ? adaptive : undefined;
  const [viewport, setViewport] = React.useState<ViewportMetrics>(() =>
    source ? fromSource(source, readViewportMetrics()) : readViewportMetrics(),
  );
  React.useEffect(() => {
    if (source) {
      const follow = () => setViewport((current) => fromSource(source, current));
      follow();
      return source.subscribe(follow);
    }
    if (!readDom || typeof window === 'undefined') return undefined;
    return BROWSER_ADAPTIVE_SOURCE.subscribe(() => setViewport(nextViewportMetrics));
  }, [readDom, source]);
  return viewport;
}
