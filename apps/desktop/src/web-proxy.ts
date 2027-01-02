/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { buildProxiedHeaders } from '@kgx/desktop/programs';
import {
  YUZU_PROXY_PATH,
  YUZU_PROXY_SESSION_PATH,
  YUZU_PROXY_TOKEN_HEADER,
} from '../server/proxy-auth.js';

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function shouldProxyWasmUrl(
  rawUrl: string,
  baseOrigin: string,
  proxyPath = YUZU_PROXY_PATH,
): boolean {
  if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return false;
  if (rawUrl.startsWith(proxyPath)) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, baseOrigin);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (parsed.origin === baseOrigin) return false;
  if (parsed.pathname.startsWith(proxyPath)) return false;
  if (LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) return false;
  return true;
}

/** Emits an absolute same-origin proxy URI so KGX WASM's `http_image_uri` recognizes `http(s)://`. */
export function rewriteUrlForHardenedProxy(
  rawUrl: string,
  baseOrigin: string,
  proxyPath = YUZU_PROXY_PATH,
): string {
  if (!shouldProxyWasmUrl(rawUrl, baseOrigin, proxyPath)) return rawUrl;
  const origin = baseOrigin.replace(/\/+$/, '');
  const absolute = new URL(rawUrl, origin).toString();
  const sep = proxyPath.includes('?') ? '&' : '?';
  return `${origin}${proxyPath}${sep}url=${encodeURIComponent(absolute)}`;
}

interface SessionTokenState {
  token: string;
  expiresAt: number;
}

let installedUninstall: (() => void) | null = null;

/**
 * Installs the WASM-only hardened proxy interceptor:
 * 1. Establishes a same-origin HMAC session via `POST /__yuzu_proxy/session` (setting the
 *    `HttpOnly; SameSite=Strict` cookie and returning a short-lived capability token).
 * 2. Rewrites eligible cross-origin `fetch()` calls (including `kgx_web` `Request` objects)
 *    through `/__yuzu_proxy`, attaching `X-Yuzu-Proxy-Token` and `credentials: 'same-origin'`.
 * 3. Automatically refreshes expiring session tokens before expiry.
 */
export async function installHardenedWasmProxy(
  proxyPath = YUZU_PROXY_PATH,
  explicitOrigin?: string,
): Promise<() => void> {
  if (installedUninstall) return installedUninstall;
  const baseOrigin =
    explicitOrigin ?? (typeof window !== 'undefined' ? window.location.origin : undefined);
  if (typeof globalThis.fetch !== 'function' || !baseOrigin) return () => undefined;

  const originalFetch = globalThis.fetch.bind(globalThis);
  const origin = baseOrigin.replace(/\/+$/, '');
  const sessionUrl = `${origin}${YUZU_PROXY_SESSION_PATH}`;

  let session: SessionTokenState | null = null;
  let mintInFlight: Promise<SessionTokenState | null> | null = null;

  const ensureSession = async (): Promise<SessionTokenState | null> => {
    if (session && session.expiresAt - Date.now() > 60_000) return session;
    if (mintInFlight) return mintInFlight;
    mintInFlight = (async () => {
      try {
        const res = await originalFetch(sessionUrl, {
          method: 'POST',
          credentials: 'same-origin',
        });
        if (!res.ok) return null;
        const json = (await res.json()) as { readonly token?: string; readonly expiresAt?: number };
        if (typeof json.token === 'string' && typeof json.expiresAt === 'number') {
          session = { token: json.token, expiresAt: json.expiresAt };
          return session;
        }
        return null;
      } catch {
        return null;
      } finally {
        mintInFlight = null;
      }
    })();
    return mintInFlight;
  };

  await ensureSession();

  const proxiedFetch: typeof fetch = async (input, init) => {
    const rawUrl =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const parsedTarget = (() => {
      try {
        return new URL(rawUrl, origin);
      } catch {
        return null;
      }
    })();
    const isAlreadyProxy =
      parsedTarget !== null &&
      parsedTarget.origin === origin &&
      parsedTarget.pathname === proxyPath;

    if (!isAlreadyProxy && !shouldProxyWasmUrl(rawUrl, origin, proxyPath)) {
      return originalFetch(input, init);
    }

    const activeSession = await ensureSession();
    const nextUrl = isAlreadyProxy
      ? parsedTarget.toString()
      : rewriteUrlForHardenedProxy(rawUrl, origin, proxyPath);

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
    const tunneled = buildProxiedHeaders(mergedHeaders, proxyPath);
    if (activeSession) tunneled[YUZU_PROXY_TOKEN_HEADER] = activeSession.token;

    if (input instanceof Request) {
      const method = (init?.method ?? input.method).toUpperCase();
      const body = init?.body ?? (method === 'GET' || method === 'HEAD' ? undefined : input.body);
      const rawMode = init?.mode ?? input.mode;
      const mode: RequestMode =
        rawMode === 'navigate' || rawMode === 'no-cors' ? 'same-origin' : rawMode;
      const hasStreamBody = typeof ReadableStream !== 'undefined' && body instanceof ReadableStream;
      const nextInit: RequestInit & { duplex?: 'half' } = {
        method,
        headers: tunneled,
        ...(body !== undefined && body !== null ? { body } : {}),
        ...(hasStreamBody ? { duplex: 'half' } : {}),
        signal: init?.signal ?? input.signal,
        cache: init?.cache ?? input.cache,
        credentials: 'same-origin',
        mode,
        redirect: init?.redirect ?? input.redirect,
      };
      return originalFetch(new Request(nextUrl, nextInit));
    }

    return originalFetch(nextUrl, {
      ...init,
      credentials: 'same-origin',
      headers: tunneled,
    });
  };

  globalThis.fetch = proxiedFetch;
  installedUninstall = () => {
    if (globalThis.fetch === proxiedFetch) globalThis.fetch = originalFetch;
    installedUninstall = null;
  };
  return installedUninstall;
}
