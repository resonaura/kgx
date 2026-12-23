/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  DEFAULT_ADAPTIVE_ENVIRONMENT,
  resolveAdaptive,
  type AdaptiveEnvironment,
  type AdaptiveValue,
  type BreakpointName,
  type ViewportMetrics,
} from '@kgx/ir';
import {
  AdaptiveStore,
  rootEnvironment,
  type AdaptiveFacts,
  type AdaptiveSource,
} from './store.js';

const FALLBACK = new AdaptiveStore(DEFAULT_ADAPTIVE_ENVIRONMENT);

export const AdaptiveContext = React.createContext<AdaptiveStore | null>(null);

/** The environment of the whole window, however deep in containers a component is. */
export const WindowContext = React.createContext<AdaptiveStore | null>(null);

/** Runs before paint in a browser, and quietly not at all on a server. */
export const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? React.useEffect : React.useLayoutEffect;

export function useAdaptiveStore(): AdaptiveStore {
  return React.useContext(AdaptiveContext) ?? FALLBACK;
}

/**
 * The store a provider hands down: its own when it is outermost or names a source, else the
 * surrounding one. The viewport a renderer was given always wins over what the source measured,
 * so styles and adaptive components agree on the size of the window.
 */
export function useProvidedAdaptiveStore(
  adaptive: AdaptiveSource | AdaptiveFacts | undefined,
  platform: AdaptiveSource | undefined,
  viewport: ViewportMetrics,
): { readonly store: AdaptiveStore; readonly window: AdaptiveStore } {
  const outer = React.useContext(AdaptiveContext);
  const outerWindow = React.useContext(WindowContext);
  const own = adaptive !== undefined || outer === null;
  const source = isSource(adaptive) ? adaptive : platform;
  const facts = isSource(adaptive) ? undefined : adaptive;
  const overrides = React.useMemo<AdaptiveFacts>(() => {
    const { width, height, dpr, ...preferences } = viewport;
    return { window: { width, height }, density: dpr, ...preferences, ...facts };
  }, [facts, viewport]);
  const store = useRootAdaptiveStore(own ? source : undefined, overrides);
  return own ? { store, window: store } : { store: outer, window: outerWindow ?? outer };
}

export function isSource(
  value: AdaptiveSource | AdaptiveFacts | undefined,
): value is AdaptiveSource {
  return value !== undefined && 'subscribe' in value;
}

/** Keeps a root store in step with a platform source and the app's overrides. */
function useRootAdaptiveStore(
  source: AdaptiveSource | undefined,
  overrides: AdaptiveFacts | undefined,
): AdaptiveStore {
  const read = () => rootEnvironment(source?.get() ?? {}, overrides);
  const [store] = React.useState(() => new AdaptiveStore(read()));
  const latest = React.useRef(read);
  latest.current = read;
  useIsomorphicLayoutEffect(() => {
    store.set(latest.current());
  }, [store, source, overrides]);
  React.useEffect(() => {
    const follow = () => store.set(latest.current());
    const leave = source?.subscribe(follow);
    // A parent's effects run before this one, and may have told the source something by then.
    follow();
    return leave;
  }, [store, source]);
  return store;
}

/**
 * Reads a part of the adaptive environment. The component renders again only when the part does
 * change, so select an answer (`(e) => e.breakpoint`) rather than the measurements behind it.
 */
export function useAdaptive<T>(
  select: (environment: AdaptiveEnvironment) => T,
  equal: (a: T, b: T) => boolean = Object.is,
): T {
  return useStorePart(useAdaptiveStore(), select, equal);
}

/**
 * The same for what covers the window, such as a dialog. The page it was opened from may be
 * narrow, scrolled or half off the screen, and none of that is the dialog's business.
 */
export function useWindowAdaptive<T>(
  select: (environment: AdaptiveEnvironment) => T,
  equal: (a: T, b: T) => boolean = Object.is,
): T {
  const near = useAdaptiveStore();
  return useStorePart(React.useContext(WindowContext) ?? near, select, equal);
}

function useStorePart<T>(
  store: AdaptiveStore,
  select: (environment: AdaptiveEnvironment) => T,
  equal: (a: T, b: T) => boolean,
): T {
  const last = React.useRef<{ readonly value: T } | null>(null);
  const read = (): T => {
    const value = select(store.get());
    if (last.current && equal(last.current.value, value)) return last.current.value;
    last.current = { value };
    return value;
  };
  return React.useSyncExternalStore(store.subscribe, read, read);
}

/** The value for the current container, input method and device family. */
export function useAdaptiveValue<T>(value: T | AdaptiveValue<T>): T {
  return useAdaptive((environment) => resolveAdaptive(value, environment));
}

/** The breakpoint of the nearest adaptive container. */
export function useBreakpoint(): BreakpointName {
  return useAdaptive((environment) => environment.breakpoint);
}
