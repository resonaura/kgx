/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Plugin } from 'vite';

/**
 * Local Vite dev & preview server CORS/cookie proxy mounted at `/__kgx_proxy?url=<target>`.
 * Enables browser/WASM Studio sessions to talk cleanly to Apple iCloud (`idmsa.apple.com`,
 * `setup.icloud.com`, `*-ckdatabasews.icloud.com`, `*.icloud-content.com`), self-hosted Immich
 * instances, and ResoMD APIs without CORS rejections or browser-stripped `Origin`/`Referer`/`Cookie`
 * headers. Active ONLY in Vite `dev` and `preview` servers — never emitted into production builds.
 *
 * Security invariant: never logs request bodies, cookies, API keys, or authorization headers.
 */

export const SYNC_PROXY_PATH = '/__kgx_proxy';

/** Minimal structural subset of Node `IncomingMessage` consumed by the proxy handler. */
export interface ProxyRequestLike extends AsyncIterable<Uint8Array | string> {
  readonly method?: string | undefined;
  readonly url?: string | undefined;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
}

/** Minimal structural subset of Node `ServerResponse` consumed by the proxy handler. */
export interface ProxyResponseLike {
  statusCode: number;
  setHeader(name: string, value: string | number | readonly string[]): unknown;
  end(chunk?: string | Uint8Array): unknown;
}

const encoder = new TextEncoder();

const STRIP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'accept-encoding',
  'origin',
  'referer',
  'cookie',
  'x-kgx-proxy-cookie',
  'x-kgx-proxy-origin',
  'x-kgx-proxy-referer',
]);

const STRIP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-encoding',
  'content-length',
  'cross-origin-resource-policy',
  'set-cookie',
]);

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

function headerString(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.length > 0) return value.join(', ');
  return undefined;
}

function defaultOriginForHost(
  hostname: string,
): { readonly origin: string; readonly referer: string } | null {
  const lower = hostname.toLowerCase();
  if (lower === 'idmsa.apple.com') {
    return { origin: 'https://idmsa.apple.com', referer: 'https://idmsa.apple.com/' };
  }
  if (
    lower.endsWith('.icloud.com') ||
    lower === 'icloud.com' ||
    lower.endsWith('.icloud-content.com')
  ) {
    return { origin: 'https://www.icloud.com', referer: 'https://www.icloud.com/' };
  }
  if (lower === 'api.rsnra.link' || lower === 'rsnra.link') {
    return { origin: 'https://rsnra.link', referer: 'https://rsnra.link/' };
  }
  if (lower === 'auth-api.rsnra.com' || lower === 'auth.rsnra.com') {
    return { origin: 'https://auth.rsnra.com', referer: 'https://auth.rsnra.com/' };
  }
  return null;
}

function parseTargetUrl(rawReqUrl: string | undefined): URL | null {
  if (!rawReqUrl) return null;
  const parsed = new URL(rawReqUrl, 'http://127.0.0.1');
  const rawTarget = parsed.searchParams.get('url');
  if (!rawTarget) return null;
  try {
    const target = new URL(rawTarget);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return null;
    return target;
  } catch {
    return null;
  }
}

function extractSetCookiePairs(headers: Headers): string | null {
  const list =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : headers.get('set-cookie')
        ? [headers.get('set-cookie')!]
        : [];
  if (list.length === 0) return null;
  const pairs: string[] = [];
  for (const raw of list) {
    for (const part of raw.split(/,(?=\s*[^;=,\s]+=)/)) {
      const semi = part.indexOf(';');
      const kv = (semi >= 0 ? part.slice(0, semi) : part).trim();
      if (kv.includes('=')) pairs.push(kv);
    }
  }
  return pairs.length > 0 ? pairs.join('; ') : null;
}

async function readRequestBody(
  req: ProxyRequestLike,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return undefined;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of req) {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    chunks.push(bytes);
    total += bytes.byteLength;
  }
  if (total === 0) return undefined;
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

function writeCorsHeaders(req: ProxyRequestLike, res: ProxyResponseLike): void {
  const reqOrigin = headerString(req.headers.origin) ?? '*';
  res.setHeader('Access-Control-Allow-Origin', reqOrigin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    headerString(req.headers['access-control-request-headers']) ??
      'Content-Type, Accept, Authorization, x-api-key, X-Apple-Widget-Key, X-Apple-ID-Session-Id, scnt, X-KGX-Proxy-Cookie, X-KGX-Proxy-Origin, X-KGX-Proxy-Referer',
  );
  res.setHeader('Access-Control-Expose-Headers', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (reqOrigin !== '*') res.setHeader('Access-Control-Allow-Credentials', 'true');
}

/** Handles a single `/__kgx_proxy?url=<encodedTarget>` request on the Vite dev/preview server. */
export async function handleSyncProxyRequest(
  req: ProxyRequestLike,
  res: ProxyResponseLike,
  fetchFn: typeof fetch = globalThis.fetch.bind(globalThis),
): Promise<void> {
  writeCorsHeaders(req, res);

  if ((req.method ?? 'GET').toUpperCase() === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const target = parseTargetUrl(req.url);
  if (!target) {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'Missing or invalid http(s) target "url" query parameter' }));
    return;
  }

  const upstreamHeaders = new Headers();
  for (const [key, rawVal] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (
      STRIP_REQUEST_HEADERS.has(lower) ||
      lower.startsWith('sec-fetch-') ||
      lower.startsWith('sec-ch-')
    ) {
      continue;
    }
    const val = headerString(rawVal);
    if (val !== undefined) upstreamHeaders.set(key, val);
  }

  const proxyCookie = headerString(req.headers['x-kgx-proxy-cookie']);
  if (proxyCookie) upstreamHeaders.set('Cookie', proxyCookie);

  const hostDefaults = defaultOriginForHost(target.hostname);
  const proxyOrigin = headerString(req.headers['x-kgx-proxy-origin']) ?? hostDefaults?.origin;
  const proxyReferer = headerString(req.headers['x-kgx-proxy-referer']) ?? hostDefaults?.referer;
  if (proxyOrigin) upstreamHeaders.set('Origin', proxyOrigin);
  if (proxyReferer) upstreamHeaders.set('Referer', proxyReferer);
  if (!upstreamHeaders.has('User-Agent')) upstreamHeaders.set('User-Agent', DEFAULT_USER_AGENT);

  const body = await readRequestBody(req);
  const method = (req.method ?? 'GET').toUpperCase();

  try {
    const upstream = await fetchFn(target.toString(), {
      method,
      headers: upstreamHeaders,
      ...(body !== undefined ? { body } : {}),
      redirect: 'follow',
    });

    res.statusCode = upstream.status;
    upstream.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (STRIP_RESPONSE_HEADERS.has(lower) || lower.startsWith('access-control-')) return;
      res.setHeader(key, value);
    });

    const cookiePairs = extractSetCookiePairs(upstream.headers);
    if (cookiePairs) res.setHeader('X-KGX-Proxy-Cookies', cookiePairs);

    if (method === 'HEAD') {
      const upstreamLen = upstream.headers.get('content-length');
      if (upstreamLen) res.setHeader('Content-Length', upstreamLen);
      res.end();
      return;
    }

    if (upstream.status === 204 || upstream.status === 205 || upstream.status === 304) {
      res.end();
      return;
    }

    const payload = new Uint8Array(await upstream.arrayBuffer());
    res.setHeader('Content-Length', String(payload.byteLength));
    res.end(payload);
  } catch (error) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: `Dev proxy upstream request failed: ${error instanceof Error ? error.message : String(error)}`,
      }),
    );
  }
}

/** Vite plugin registering `/__kgx_proxy` on both `vite dev` and `vite preview` servers. */
export function kgxSyncProxyPlugin(): Plugin {
  return {
    name: 'kgx-sync-proxy',
    configureServer(server) {
      server.middlewares.use(SYNC_PROXY_PATH, (req, res) => {
        void handleSyncProxyRequest(req, res);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use(SYNC_PROXY_PATH, (req, res) => {
        void handleSyncProxyRequest(req, res);
      });
    },
  };
}
