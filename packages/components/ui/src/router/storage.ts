/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import {
  normalizePathname,
  parseLocationInput,
  type RouteTo,
  type RouterLocation,
} from './location.js';

export type RouterAction = 'POP' | 'PUSH' | 'REPLACE';

export interface HistoryChangeEvent {
  readonly action: RouterAction;
  readonly location: RouterLocation;
  readonly index: number;
}

export type HistoryListener = (event: HistoryChangeEvent) => void;

/** Synchronous key-value persistence port for non-browser or offline route state. */
export interface RouterStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

/** Asynchronous persistence port (e.g., React Native AsyncStorage or Electron IPC storage). */
export interface AsyncRouterStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem?(key: string): Promise<void>;
}

export type AnyRouterStorage = RouterStorage | AsyncRouterStorage;

/** Cross-platform navigation history contract implemented by browser, memory, and host adapters. */
export interface RouterHistory {
  readonly location: RouterLocation;
  readonly entries: readonly RouterLocation[];
  readonly index: number;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  push(to: RouteTo, state?: unknown): void;
  replace(to: RouteTo, state?: unknown): void;
  go(delta: number): void;
  back(): void;
  forward(): void;
  subscribe(listener: HistoryListener): () => void;
  dispose(): void;
}

export interface PersistedSnapshot {
  readonly version: 1;
  readonly index: number;
  readonly entries: readonly RouterLocation[];
}

export const DEFAULT_ROUTER_STORAGE_KEY = 'kgx.router.state.v1';

let keySeq = 0;
export function nextLocationKey(): string {
  keySeq += 1;
  return `k${keySeq.toString(36)}`;
}

export function makeLocation(to: RouteTo, basePathname: string, state?: unknown): RouterLocation {
  const parsed = parseLocationInput(to, basePathname);
  return {
    pathname: parsed.pathname,
    search: parsed.search,
    hash: parsed.hash,
    ...(state !== undefined ? { state } : {}),
    key: nextLocationKey(),
  };
}

export function isPromiseLike<T>(value: T | Promise<T>): value is Promise<T> {
  return (
    value !== null &&
    typeof value === 'object' &&
    'then' in value &&
    typeof (value as Promise<T>).then === 'function'
  );
}

function safeJsonClone(value: unknown): unknown {
  if (value === undefined) return undefined;
  try {
    return JSON.parse(JSON.stringify(value)) as unknown;
  } catch {
    return undefined;
  }
}

export function serializeSnapshot(entries: readonly RouterLocation[], index: number): string {
  const payload: PersistedSnapshot = {
    version: 1,
    index,
    entries: entries.map((entry) => {
      const clonedState = safeJsonClone(entry.state);
      return {
        pathname: entry.pathname,
        search: entry.search,
        hash: entry.hash,
        key: entry.key,
        ...(clonedState !== undefined ? { state: clonedState } : {}),
      };
    }),
  };
  return JSON.stringify(payload);
}

export function parseSnapshot(raw: string | null): PersistedSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedSnapshot> | null;
    if (
      !parsed ||
      parsed.version !== 1 ||
      !Array.isArray(parsed.entries) ||
      parsed.entries.length === 0
    ) {
      return null;
    }
    const entries: RouterLocation[] = parsed.entries
      .filter((item): item is RouterLocation => Boolean(item && typeof item.pathname === 'string'))
      .map((item) => ({
        pathname: normalizePathname(item.pathname),
        search: typeof item.search === 'string' ? item.search : '',
        hash: typeof item.hash === 'string' ? item.hash : '',
        key: typeof item.key === 'string' && item.key ? item.key : nextLocationKey(),
        ...(item.state !== undefined ? { state: item.state } : {}),
      }));
    if (entries.length === 0) return null;
    const rawIdx =
      typeof parsed.index === 'number' && Number.isFinite(parsed.index)
        ? Math.trunc(parsed.index)
        : entries.length - 1;
    const index = Math.max(0, Math.min(entries.length - 1, rawIdx));
    return { version: 1, index, entries };
  } catch {
    return null;
  }
}

export function writeSnapshotToStorage(
  storage: AnyRouterStorage | undefined,
  key: string,
  entries: readonly RouterLocation[],
  index: number,
): void {
  if (!storage) return;
  try {
    const serialized = serializeSnapshot(entries, index);
    const result = storage.setItem(key, serialized);
    if (isPromiseLike(result)) {
      result.catch(() => undefined);
    }
  } catch {
    // Storage quota or restricted WebView contexts must not crash navigation.
  }
}

/** Returns `window.localStorage` when available without throwing in sandboxed/non-DOM runtimes. */
export function getDefaultWebStorage(): RouterStorage | undefined {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return undefined;
    const probeKey = '__kgx_router_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return window.localStorage;
  } catch {
    return undefined;
  }
}
