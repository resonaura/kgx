/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import {
  createPlatformHistory,
  type PlatformHistoryOptions,
  type RouterHistory,
} from './history.js';
import {
  parseLocationInput,
  parseSearch,
  stringifySearch,
  updateSearch,
  type RouteTo,
  type RouterLocation,
} from './location.js';

export interface RouterNavigateOptions {
  readonly replace?: boolean;
  readonly state?: unknown;
  /**
   * Preserves active query parameters across route changes (`true` preserves all existing keys
   * unless overridden by the target; an array preserves only the named query keys).
   */
  readonly keepQuery?: boolean | readonly string[];
}

export interface RouterOptions extends PlatformHistoryOptions {
  readonly history?: RouterHistory;
}

function mergeKeptQuery(
  target: RouteTo,
  currentLocation: RouterLocation,
  keepQuery: boolean | readonly string[] | undefined,
): RouteTo {
  if (!keepQuery || !currentLocation.search) return target;
  const parsed = parseLocationInput(target, currentLocation.pathname);
  const currentParams = parseSearch(currentLocation.search);
  const nextParams = parseSearch(parsed.search);
  const merged: Record<string, string> = {};

  for (const [key, value] of Object.entries(currentParams)) {
    if (keepQuery === true || keepQuery.includes(key)) {
      merged[key] = value;
    }
  }
  for (const [key, value] of Object.entries(nextParams)) {
    merged[key] = value;
  }

  return {
    pathname: parsed.pathname,
    search: stringifySearch(merged),
    hash: parsed.hash,
  };
}

/**
 * Cross-platform navigation controller shared across DOM, WASM, native desktop, and mobile renderers.
 * Delegates history storage and URL synchronization to an injected `RouterHistory` port.
 */
export class KgxRouter {
  readonly history: RouterHistory;
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribeHistory: () => void;

  constructor(history: RouterHistory) {
    this.history = history;
    this.unsubscribeHistory = this.history.subscribe(() => {
      for (const listener of Array.from(this.listeners)) {
        listener();
      }
    });
  }

  get location(): RouterLocation {
    return this.history.location;
  }

  get entries(): readonly RouterLocation[] {
    return this.history.entries;
  }

  get index(): number {
    return this.history.index;
  }

  get canGoBack(): boolean {
    return this.history.canGoBack;
  }

  get canGoForward(): boolean {
    return this.history.canGoForward;
  }

  navigate(to: RouteTo, options: RouterNavigateOptions = {}): void {
    const resolved = mergeKeptQuery(to, this.location, options.keepQuery);
    if (options.replace) {
      this.history.replace(resolved, options.state);
    } else {
      this.history.push(resolved, options.state);
    }
  }

  replace(to: RouteTo, state?: unknown): void {
    this.navigate(to, { replace: true, state });
  }

  /** Opens a deep-link or external app URI (`kgx://...`, `/path?x=1`) through the router. */
  openUrl(url: string, options: RouterNavigateOptions = {}): void {
    this.navigate(url, options);
  }

  go(delta: number): void {
    this.history.go(delta);
  }

  back(): void {
    this.history.back();
  }

  forward(): void {
    this.history.forward();
  }

  getQuery(key: string): string | null {
    const value = parseSearch(this.location.search)[key];
    return value ?? null;
  }

  getQueryParams(): Readonly<Record<string, string>> {
    return parseSearch(this.location.search);
  }

  setQuery(
    patch: Readonly<Record<string, string | null | undefined>>,
    options: Omit<RouterNavigateOptions, 'keepQuery'> = {},
  ): void {
    const nextSearch = updateSearch(this.location.search, patch);
    this.navigate(
      {
        pathname: this.location.pathname,
        search: nextSearch,
        hash: this.location.hash,
      },
      options,
    );
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.unsubscribeHistory();
    this.listeners.clear();
    this.history.dispose();
  }
}

/** Creates a `KgxRouter` using an explicit `history` adapter or auto-detected `createPlatformHistory`. */
export function createRouter(options: RouterOptions = {}): KgxRouter {
  const history = options.history ?? createPlatformHistory(options);
  return new KgxRouter(history);
}
