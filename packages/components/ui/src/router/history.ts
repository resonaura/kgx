/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import {
  formatLocation,
  normalizePathname,
  parseLocationInput,
  type RouteTo,
  type RouterLocation,
} from './location.js';
import {
  DEFAULT_ROUTER_STORAGE_KEY,
  getDefaultWebStorage,
  isPromiseLike,
  makeLocation,
  nextLocationKey,
  parseSnapshot,
  writeSnapshotToStorage,
  type AnyRouterStorage,
  type HistoryChangeEvent,
  type HistoryListener,
  type RouterAction,
  type RouterHistory,
} from './storage.js';

export type {
  AnyRouterStorage,
  AsyncRouterStorage,
  HistoryChangeEvent,
  HistoryListener,
  RouterAction,
  RouterHistory,
  RouterStorage,
} from './storage.js';
export { getDefaultWebStorage } from './storage.js';

const DEFAULT_MAX_ENTRIES = 100;

export interface MemoryHistoryOptions {
  readonly initialEntries?: readonly RouteTo[];
  readonly initialIndex?: number;
  readonly storage?: AnyRouterStorage;
  readonly storageKey?: string;
  readonly maxEntries?: number;
}

/**
 * In-memory navigation stack with optional persistent storage (`RouterStorage` / `AsyncRouterStorage`).
 * Used on platforms without a browser URL bar (KGX native engine, desktop windows, mobile, tests).
 */
export class MemoryRouterHistory implements RouterHistory {
  private readonly listeners = new Set<HistoryListener>();
  private readonly storage?: AnyRouterStorage;
  private readonly storageKey: string;
  private readonly maxEntries: number;
  private stack: RouterLocation[];
  private cursor: number;
  private mutated = false;
  private disposed = false;

  constructor(options: MemoryHistoryOptions = {}) {
    this.storage = options.storage;
    this.storageKey = options.storageKey ?? DEFAULT_ROUTER_STORAGE_KEY;
    this.maxEntries = Math.max(2, options.maxEntries ?? DEFAULT_MAX_ENTRIES);

    const seed = options.initialEntries?.length ? options.initialEntries : ['/'];
    this.stack = seed.map((entry) => makeLocation(entry, '/'));
    const requestedIndex = options.initialIndex ?? this.stack.length - 1;
    this.cursor = Math.max(0, Math.min(this.stack.length - 1, requestedIndex));

    this.restorePersisted();
  }

  private restorePersisted(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (isPromiseLike(raw)) {
        raw.then(
          (resolved) => {
            if (this.disposed || this.mutated) return;
            const snapshot = parseSnapshot(resolved);
            if (!snapshot) return;
            this.stack = [...snapshot.entries];
            this.cursor = snapshot.index;
            this.emit('POP');
          },
          () => undefined,
        );
        return;
      }
      const snapshot = parseSnapshot(raw);
      if (snapshot) {
        this.stack = [...snapshot.entries];
        this.cursor = snapshot.index;
      }
    } catch {
      // Ignore storage read errors and retain initial entries.
    }
  }

  get location(): RouterLocation {
    return this.stack[this.cursor]!;
  }

  get entries(): readonly RouterLocation[] {
    return this.stack;
  }

  get index(): number {
    return this.cursor;
  }

  get canGoBack(): boolean {
    return this.cursor > 0;
  }

  get canGoForward(): boolean {
    return this.cursor < this.stack.length - 1;
  }

  push(to: RouteTo, state?: unknown): void {
    if (this.disposed) return;
    this.mutated = true;
    const next = makeLocation(to, this.location.pathname, state);
    const sliced = this.stack.slice(0, this.cursor + 1);
    sliced.push(next);
    if (sliced.length > this.maxEntries) {
      sliced.splice(0, sliced.length - this.maxEntries);
    }
    this.stack = sliced;
    this.cursor = sliced.length - 1;
    writeSnapshotToStorage(this.storage, this.storageKey, this.stack, this.cursor);
    this.emit('PUSH');
  }

  replace(to: RouteTo, state?: unknown): void {
    if (this.disposed) return;
    this.mutated = true;
    const next = makeLocation(to, this.location.pathname, state);
    const updated = [...this.stack];
    updated[this.cursor] = next;
    this.stack = updated;
    writeSnapshotToStorage(this.storage, this.storageKey, this.stack, this.cursor);
    this.emit('REPLACE');
  }

  go(delta: number): void {
    if (this.disposed || delta === 0) return;
    const nextIdx = Math.max(0, Math.min(this.stack.length - 1, this.cursor + delta));
    if (nextIdx === this.cursor) return;
    this.mutated = true;
    this.cursor = nextIdx;
    writeSnapshotToStorage(this.storage, this.storageKey, this.stack, this.cursor);
    this.emit('POP');
  }

  back(): void {
    this.go(-1);
  }

  forward(): void {
    this.go(1);
  }

  subscribe(listener: HistoryListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
  }

  private emit(action: RouterAction): void {
    const event: HistoryChangeEvent = {
      action,
      location: this.location,
      index: this.cursor,
    };
    for (const listener of Array.from(this.listeners)) {
      listener(event);
    }
  }
}

export interface BrowserHistoryOptions {
  readonly mode?: 'path' | 'hash';
  readonly basePath?: string;
  readonly storage?: AnyRouterStorage;
  readonly storageKey?: string;
}

function stripBasePath(pathname: string, basePath: string): string {
  const normalizedBase = normalizePathname(basePath);
  if (normalizedBase === '/') return normalizePathname(pathname);
  const normPath = normalizePathname(pathname);
  if (normPath === normalizedBase) return '/';
  if (normPath.startsWith(`${normalizedBase}/`)) {
    return normPath.slice(normalizedBase.length) || '/';
  }
  return normPath;
}

function withBasePath(pathname: string, basePath: string): string {
  const normalizedBase = normalizePathname(basePath);
  const normPath = normalizePathname(pathname);
  if (normalizedBase === '/') return normPath;
  return normPath === '/' ? normalizedBase : `${normalizedBase}${normPath}`;
}

/**
 * Browser URL bar adapter using `window.history` and `popstate` (path or hash mode).
 * Reference-counts DOM listeners inside `subscribe` so React StrictMode double-mounts stay clean.
 */
export class BrowserRouterHistory implements RouterHistory {
  private readonly listeners = new Set<HistoryListener>();
  private readonly mode: 'path' | 'hash';
  private readonly basePath: string;
  private readonly storage?: AnyRouterStorage;
  private readonly storageKey: string;
  private stack: RouterLocation[];
  private cursor: number;
  private attached = false;

  constructor(options: BrowserHistoryOptions = {}) {
    this.mode = options.mode ?? 'path';
    this.basePath = options.basePath ? normalizePathname(options.basePath) : '/';
    this.storage = options.storage;
    this.storageKey = options.storageKey ?? DEFAULT_ROUTER_STORAGE_KEY;
    const initial = this.readWindowLocation();
    this.stack = [initial];
    this.cursor = 0;
  }

  private readWindowLocation(): RouterLocation {
    if (typeof window === 'undefined' || !window.location) {
      return makeLocation('/', '/');
    }
    const rawTarget =
      this.mode === 'hash'
        ? window.location.hash.replace(/^#/, '') || '/'
        : `${stripBasePath(window.location.pathname, this.basePath)}${window.location.search}${window.location.hash}`;
    const stateObj = window.history.state as {
      readonly kgxState?: unknown;
      readonly kgxKey?: string;
    } | null;
    const parsed = parseLocationInput(rawTarget, '/');
    return {
      pathname: parsed.pathname,
      search: parsed.search,
      hash: parsed.hash,
      ...(stateObj?.kgxState !== undefined ? { state: stateObj.kgxState } : {}),
      key:
        typeof stateObj?.kgxKey === 'string' && stateObj.kgxKey
          ? stateObj.kgxKey
          : nextLocationKey(),
    };
  }

  private writeWindowHistory(method: 'pushState' | 'replaceState', loc: RouterLocation): void {
    if (typeof window === 'undefined' || !window.history) return;
    const formatted =
      this.mode === 'hash'
        ? `#${formatLocation(loc)}`
        : `${withBasePath(loc.pathname, this.basePath)}${loc.search}${loc.hash}`;
    window.history[method](
      { kgxKey: loc.key, ...(loc.state !== undefined ? { kgxState: loc.state } : {}) },
      '',
      formatted,
    );
  }

  private readonly onPopState = () => {
    const next = this.readWindowLocation();
    const existingIdx = this.stack.findIndex((entry) => entry.key === next.key);
    if (existingIdx >= 0) {
      this.cursor = existingIdx;
      const updated = [...this.stack];
      updated[existingIdx] = next;
      this.stack = updated;
    } else {
      const sliced = this.stack.slice(0, this.cursor + 1);
      sliced.push(next);
      this.stack = sliced;
      this.cursor = sliced.length - 1;
    }
    writeSnapshotToStorage(this.storage, this.storageKey, this.stack, this.cursor);
    this.emit('POP');
  };

  private ensureDomListener(): void {
    if (this.attached || typeof window === 'undefined') return;
    window.addEventListener('popstate', this.onPopState);
    if (this.mode === 'hash') {
      window.addEventListener('hashchange', this.onPopState);
    }
    this.attached = true;
  }

  private detachDomListener(): void {
    if (!this.attached || typeof window === 'undefined') return;
    window.removeEventListener('popstate', this.onPopState);
    if (this.mode === 'hash') {
      window.removeEventListener('hashchange', this.onPopState);
    }
    this.attached = false;
  }

  get location(): RouterLocation {
    return this.stack[this.cursor]!;
  }

  get entries(): readonly RouterLocation[] {
    return this.stack;
  }

  get index(): number {
    return this.cursor;
  }

  get canGoBack(): boolean {
    return this.cursor > 0;
  }

  get canGoForward(): boolean {
    return this.cursor < this.stack.length - 1;
  }

  push(to: RouteTo, state?: unknown): void {
    const next = makeLocation(to, this.location.pathname, state);
    const sliced = this.stack.slice(0, this.cursor + 1);
    sliced.push(next);
    if (sliced.length > DEFAULT_MAX_ENTRIES) {
      sliced.splice(0, sliced.length - DEFAULT_MAX_ENTRIES);
    }
    this.stack = sliced;
    this.cursor = sliced.length - 1;
    this.writeWindowHistory('pushState', next);
    writeSnapshotToStorage(this.storage, this.storageKey, this.stack, this.cursor);
    this.emit('PUSH');
  }

  replace(to: RouteTo, state?: unknown): void {
    const next = makeLocation(to, this.location.pathname, state);
    const updated = [...this.stack];
    updated[this.cursor] = next;
    this.stack = updated;
    this.writeWindowHistory('replaceState', next);
    writeSnapshotToStorage(this.storage, this.storageKey, this.stack, this.cursor);
    this.emit('REPLACE');
  }

  go(delta: number): void {
    if (delta === 0) return;
    if (typeof window !== 'undefined' && typeof window.history?.go === 'function') {
      window.history.go(delta);
    }
  }

  back(): void {
    this.go(-1);
  }

  forward(): void {
    this.go(1);
  }

  subscribe(listener: HistoryListener): () => void {
    this.listeners.add(listener);
    this.ensureDomListener();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.detachDomListener();
      }
    };
  }

  dispose(): void {
    this.listeners.clear();
    this.detachDomListener();
  }

  private emit(action: RouterAction): void {
    const event: HistoryChangeEvent = {
      action,
      location: this.location,
      index: this.cursor,
    };
    for (const listener of Array.from(this.listeners)) {
      listener(event);
    }
  }
}

export interface PlatformHistoryOptions {
  readonly mode?: 'auto' | 'browser' | 'hash' | 'memory';
  readonly basePath?: string;
  readonly initialEntries?: readonly RouteTo[];
  readonly initialIndex?: number;
  readonly storage?: AnyRouterStorage | null;
  readonly storageKey?: string;
}

function canUseBrowserHistory(mode: 'path' | 'hash'): boolean {
  if (typeof window === 'undefined' || typeof window.location === 'undefined') return false;
  const protocol = window.location.protocol;
  if (mode === 'hash') {
    return (
      typeof window.history !== 'undefined' &&
      (protocol === 'http:' || protocol === 'https:' || protocol === 'file:')
    );
  }
  return (
    (protocol === 'http:' || protocol === 'https:') &&
    typeof window.history?.pushState === 'function' &&
    typeof window.history?.replaceState === 'function'
  );
}

/** Creates an isolated memory history (ideal for headless hosts, desktop windows, mobile, and tests). */
export function createMemoryHistory(options?: MemoryHistoryOptions): MemoryRouterHistory {
  return new MemoryRouterHistory(options);
}

/** Creates a browser history adapter backed by `window.history` and `popstate`. */
export function createBrowserHistory(options?: BrowserHistoryOptions): BrowserRouterHistory {
  return new BrowserRouterHistory(options);
}

/**
 * Picks the appropriate history backend for the active KGX host:
 * - Browser (`http(s):` or explicit `hash`): `BrowserRouterHistory` synced with the URL bar
 * - Native desktop / Electron `file://` / React Native mobile / headless: persisted `MemoryRouterHistory`
 */
export function createPlatformHistory(options: PlatformHistoryOptions = {}): RouterHistory {
  const requested = options.mode ?? 'auto';
  const resolvedStorage =
    options.storage === null ? undefined : (options.storage ?? getDefaultWebStorage());

  if (requested === 'memory') {
    return new MemoryRouterHistory({
      initialEntries: options.initialEntries,
      initialIndex: options.initialIndex,
      storage: resolvedStorage,
      storageKey: options.storageKey,
    });
  }

  const browserMode = requested === 'hash' ? 'hash' : 'path';
  if (requested === 'browser' || canUseBrowserHistory(browserMode)) {
    if (canUseBrowserHistory(browserMode)) {
      return new BrowserRouterHistory({
        mode: browserMode,
        basePath: options.basePath,
        storage: resolvedStorage,
        storageKey: options.storageKey,
      });
    }
  }

  return new MemoryRouterHistory({
    initialEntries: options.initialEntries,
    initialIndex: options.initialIndex,
    storage: resolvedStorage,
    storageKey: options.storageKey,
  });
}
