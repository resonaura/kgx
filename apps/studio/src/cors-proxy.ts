/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { SYNC_PROXY_PATH, buildProxiedHeaders } from '@kgx/desktop/programs';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * Returns `true` when `rawUrl` points to a non-loopback cross-origin `http(s)` host that should
 * be routed through the local Vite dev/preview CORS proxy in WASM mode.
 */
export function shouldProxyExternalUrl(
  rawUrl: string,
  baseOrigin: string,
  proxyPath = SYNC_PROXY_PATH,
): boolean {
  if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return false;
  if (rawUrl.startsWith(proxyPath)) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, baseOrigin);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (parsed.origin === baseOrigin) return false;
  if (parsed.pathname === proxyPath) return false;
  if (LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) return false;
  return true;
}

/** Rewrites eligible cross-origin `http(s)` URLs through `<origin>/__kgx_proxy?url=<encoded>`.
 * Emits an absolute URI because KGX's native/WASM `<img>` loader requires an explicit `http(s)://`
 * scheme (`http_image_uri`) and otherwise treats relative paths as local files. */
export function rewriteUrlForWasmProxy(
  rawUrl: string,
  baseOrigin: string,
  proxyPath = SYNC_PROXY_PATH,
): string {
  if (!shouldProxyExternalUrl(rawUrl, baseOrigin, proxyPath)) return rawUrl;
  const origin = baseOrigin.replace(/\/+$/, '');
  const absolute = new URL(rawUrl, origin).toString();
  const sep = proxyPath.includes('?') ? '&' : '?';
  return `${origin}${proxyPath}${sep}url=${encodeURIComponent(absolute)}`;
}

let activeUninstall: (() => void) | null = null;

/**
 * Installs a WASM-only global `fetch` interceptor that routes cross-origin `http(s)` requests
 * (Cinema, Stocks/Yahoo Finance, IMDb, Wikipedia, Weather, Maps, Music, News, etc.) through
 * Studio's Vite dev/preview proxy (`/__kgx_proxy`). Never installed in DOM or native Linux builds.
 */
export function installWasmCorsProxy(
  proxyPath = SYNC_PROXY_PATH,
  explicitOrigin?: string,
): () => void {
  if (activeUninstall) return activeUninstall;
  const baseOrigin =
    explicitOrigin ?? (typeof window !== 'undefined' ? window.location.origin : undefined);
  if (typeof globalThis.fetch !== 'function' || !baseOrigin) {
    return () => undefined;
  }

  const originalFetch = globalThis.fetch.bind(globalThis);

  const proxiedFetch: typeof fetch = (input, init) => {
    const rawUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (!shouldProxyExternalUrl(rawUrl, baseOrigin, proxyPath)) {
      return originalFetch(input, init);
    }

    const nextUrl = rewriteUrlForWasmProxy(rawUrl, baseOrigin, proxyPath);
    const mergedHeaders: Record<string, string> = {};
    if (input instanceof Request) {
      input.headers.forEach((value, key) => {
        mergedHeaders[key] = value;
      });
    }
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => {
        mergedHeaders[key] = value;
      });
    }
    const tunneledHeaders = buildProxiedHeaders(mergedHeaders, proxyPath);

    if (input instanceof Request) {
      const method = (init?.method ?? input.method).toUpperCase();
      const body = init?.body ?? (method === 'GET' || method === 'HEAD' ? undefined : input.body);
      const rawMode = init?.mode ?? input.mode;
      const mode: RequestMode =
        rawMode === 'navigate' || rawMode === 'no-cors' ? 'same-origin' : rawMode;
      const hasStreamBody = typeof ReadableStream !== 'undefined' && body instanceof ReadableStream;
      const nextInit: RequestInit & { duplex?: 'half' } = {
        method,
        headers: tunneledHeaders,
        ...(body !== undefined && body !== null ? { body } : {}),
        ...(hasStreamBody ? { duplex: 'half' } : {}),
        signal: init?.signal ?? input.signal,
        cache: init?.cache ?? input.cache,
        credentials: init?.credentials ?? input.credentials,
        mode,
        redirect: init?.redirect ?? input.redirect,
      };
      return originalFetch(new Request(nextUrl, nextInit));
    }

    return originalFetch(nextUrl, {
      ...init,
      headers: tunneledHeaders,
    });
  };

  globalThis.fetch = proxiedFetch;
  activeUninstall = () => {
    if (globalThis.fetch === proxiedFetch) globalThis.fetch = originalFetch;
    activeUninstall = null;
  };
  return activeUninstall;
}
