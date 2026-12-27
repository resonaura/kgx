/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Shared proxy-routing & cookie-tunnel helpers for browser/WASM Studio dev server (`/__kgx_proxy`)
 * and direct Node/YuzuOS hosts. Moves browser-forbidden headers (`Origin`, `Referer`, `Cookie`)
 * into safe tunnel headers when routed through the dev proxy and recovers `Set-Cookie` values from
 * `X-KGX-Proxy-Cookies` without exposing credentials in logs or query strings.
 */

export const SYNC_PROXY_PATH = '/__kgx_proxy';
export const PROXY_HEADER_COOKIE = 'X-KGX-Proxy-Cookie';
export const PROXY_HEADER_ORIGIN = 'X-KGX-Proxy-Origin';
export const PROXY_HEADER_REFERER = 'X-KGX-Proxy-Referer';
export const PROXY_HEADER_RESPONSE_COOKIES = 'x-kgx-proxy-cookies';

let defaultSyncProxy: string | undefined;

/** Configures the default dev-server proxy base path (e.g. `/__kgx_proxy` in Studio). */
export function setDefaultSyncProxy(proxyUrl: string | undefined): void {
  const clean = proxyUrl?.trim().replace(/\/+$/, '');
  defaultSyncProxy = clean || undefined;
}

/** Returns the active default proxy path, or `undefined` on direct hosts (YuzuOS / Node). */
export function getDefaultSyncProxy(): string | undefined {
  return defaultSyncProxy;
}

/** Resolves which proxy URL applies: explicit `''` disables proxying; `undefined` uses default. */
export function effectiveSyncProxy(proxyUrl?: string): string | undefined {
  if (proxyUrl !== undefined) {
    const clean = proxyUrl.trim().replace(/\/+$/, '');
    return clean || undefined;
  }
  return defaultSyncProxy;
}

/** Rewrites an upstream URL to route through the dev proxy when active. */
export function resolveProxiedUrl(targetUrl: string, proxyUrl?: string): string {
  const active = effectiveSyncProxy(proxyUrl);
  if (!active) return targetUrl;
  const sep = active.includes('?') ? '&' : '?';
  return `${active}${sep}url=${encodeURIComponent(targetUrl)}`;
}

/**
 * Adapts request headers for browser-to-dev-proxy transport: moves forbidden Fetch headers
 * (`Origin`, `Referer`, `Cookie`) into `X-KGX-Proxy-*` headers so the Vite middleware restores
 * them verbatim on the upstream request.
 */
export function buildProxiedHeaders(
  headers: Readonly<Record<string, string>>,
  proxyUrl?: string,
): Record<string, string> {
  const active = effectiveSyncProxy(proxyUrl);
  if (!active) return { ...headers };

  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.toLowerCase();
    if (lower === 'cookie') out[PROXY_HEADER_COOKIE] = value;
    else if (lower === 'origin') out[PROXY_HEADER_ORIGIN] = value;
    else if (lower === 'referer') out[PROXY_HEADER_REFERER] = value;
    else out[key] = value;
  }
  return out;
}

/** Parses one or more raw `Set-Cookie` header strings into `name=value` cookie pairs. */
export function parseSetCookiePairs(rawHeaders: readonly string[]): readonly string[] {
  const pairs: string[] = [];
  for (const header of rawHeaders) {
    // Split comma-joined Set-Cookie headers while preserving Expires=Wed, 21 Oct ... commas.
    const parts = header.split(/,(?=\s*[^;=,\s]+=)/);
    for (const part of parts) {
      const firstSemi = part.indexOf(';');
      const kv = (firstSemi >= 0 ? part.slice(0, firstSemi) : part).trim();
      if (kv.includes('=')) pairs.push(kv);
    }
  }
  return pairs;
}

/** Extracts normalized `name=value; ...` cookies from either dev proxy or direct Node responses. */
export function extractResponseCookies(headers: Headers): string | undefined {
  const proxied = headers.get(PROXY_HEADER_RESPONSE_COOKIES);
  if (proxied && proxied.trim() !== '') return proxied.trim();

  const list =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : headers.get('set-cookie')
        ? [headers.get('set-cookie')!]
        : [];
  if (list.length === 0) return undefined;
  const pairs = parseSetCookiePairs(list);
  return pairs.length > 0 ? pairs.join('; ') : undefined;
}

/** Merges multiple `name=value; ...` cookie strings chronologically (later values win). */
export function mergeCookieHeaders(
  ...sources: readonly (string | undefined)[]
): string | undefined {
  const jar = new Map<string, string>();
  for (const src of sources) {
    if (!src) continue;
    for (const piece of src.split(';')) {
      const trimmed = piece.trim();
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      jar.set(trimmed.slice(0, eq).trim(), trimmed.slice(eq + 1).trim());
    }
  }
  if (jar.size === 0) return undefined;
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}
