/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomBytes } from 'node:crypto';
import type { Plugin } from 'vite';
import {
  defaultAppleOrigin,
  extractSetCookiePairs,
  headerStr,
  mintProxySession,
  readBodyCapped,
  readResponseCapped,
  sendProxyJson,
  verifyProxySession,
  writeScopedCorsHeaders,
  YUZU_PROXY_COOKIE,
  YUZU_PROXY_PATH,
  YUZU_PROXY_SESSION_PATH,
  YUZU_PROXY_TOKEN_HEADER,
} from './proxy-auth.js';
import {
  validateProxyTarget,
  type DnsResolver,
  type HostRule,
  type ProxyCapability,
} from './proxy-policy.js';

export {
  YUZU_PROXY_COOKIE,
  YUZU_PROXY_PATH,
  YUZU_PROXY_SESSION_PATH,
  YUZU_PROXY_TOKEN_HEADER,
} from './proxy-auth.js';

export interface ProxyRequestLike extends AsyncIterable<Uint8Array | string> {
  readonly method?: string | undefined;
  readonly url?: string | undefined;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  readonly socket?: { readonly remoteAddress?: string | undefined } | undefined;
}

export interface ProxyResponseLike {
  statusCode: number;
  setHeader(name: string, value: string | number | readonly string[]): unknown;
  end(chunk?: string | Uint8Array): unknown;
}

export interface HardenedProxyOptions {
  /** Exact allowed browser origins (e.g. `['http://localhost:5174', 'http://127.0.0.1:5174']`). */
  readonly allowedOrigins: readonly string[];
  readonly secret?: Buffer;
  readonly tokenTtlMs?: number;
  readonly maxBodyBytes?: number;
  readonly maxRequestsPerMinute?: number;
  readonly maxRedirects?: number;
  readonly timeoutMs?: number;
  readonly enabledCapabilities?: ReadonlySet<ProxyCapability>;
  readonly extraRules?: readonly HostRule[];
  readonly resolveDns?: DnsResolver;
  readonly fetchFn?: typeof fetch;
  readonly now?: () => number;
}

export interface HardenedProxyHandler {
  readonly handle: (req: ProxyRequestLike, res: ProxyResponseLike) => Promise<void>;
  readonly mintSessionForTest: (origin: string) => {
    readonly cookie: string;
    readonly token: string;
  };
}

const DEFAULT_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

const STRIP_REQ_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'accept-encoding',
  'origin',
  'referer',
  'cookie',
  YUZU_PROXY_TOKEN_HEADER,
  'x-kgx-proxy-cookie',
  'x-kgx-proxy-origin',
  'x-kgx-proxy-referer',
]);

const STRIP_RES_HEADERS = new Set([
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

/**
 * Creates a hardened, abuse-resistant YuzuOS network proxy:
 * 1. Strict same-origin + Fetch Metadata enforcement (never emits `Access-Control-Allow-Origin: *`).
 * 2. Requires BOTH `HttpOnly; SameSite=Strict` HMAC session cookie AND matching session-bound
 *    `X-Yuzu-Proxy-Token` header so external websites, hotlinks, and standalone scripts get 403.
 * 3. Strict capability-scoped HTTPS host/method allowlist + DNS SSRF guard + manual redirect checks.
 * 4. Sliding-window per-session & per-IP rate limits + 15 MiB payload cap + 15s upstream timeout.
 */
export function createHardenedProxy(options: HardenedProxyOptions): HardenedProxyHandler {
  const allowed = new Set(options.allowedOrigins.map((o) => o.replace(/\/+$/, '').toLowerCase()));
  const secret = options.secret ?? randomBytes(32);
  const tokenTtlMs = options.tokenTtlMs ?? 30 * 60_000;
  const maxBodyBytes = options.maxBodyBytes ?? 15 * 1024 * 1024;
  const maxPerMinute = options.maxRequestsPerMinute ?? 240;
  const maxRedirects = options.maxRedirects ?? 3;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
  const now = options.now ?? Date.now;
  const buckets = new Map<string, number[]>();

  const isOriginAllowed = (rawOrigin: string | undefined): string | null => {
    if (!rawOrigin) return null;
    const clean = rawOrigin.replace(/\/+$/, '').toLowerCase();
    return allowed.has(clean) ? rawOrigin.replace(/\/+$/, '') : null;
  };

  const originFromReferer = (rawReferer: string | undefined): string | null => {
    if (!rawReferer) return null;
    try {
      return isOriginAllowed(new URL(rawReferer).origin);
    } catch {
      return null;
    }
  };

  const checkRateLimit = (key: string): boolean => {
    const ts = now();
    const cutoff = ts - 60_000;
    const list = (buckets.get(key) ?? []).filter((t) => t > cutoff);
    if (list.length >= maxPerMinute) {
      buckets.set(key, list);
      return false;
    }
    list.push(ts);
    buckets.set(key, list);
    if (buckets.size > 1024) {
      for (const [k, v] of buckets) {
        if (v.length === 0 || v[v.length - 1]! <= cutoff) buckets.delete(k);
      }
    }
    return true;
  };

  const handle = async (req: ProxyRequestLike, res: ProxyResponseLike): Promise<void> => {
    const method = (req.method ?? 'GET').toUpperCase();
    const parsedReq = new URL(req.url ?? '/', 'http://127.0.0.1');

    const fetchSite = headerStr(req.headers['sec-fetch-site'])?.toLowerCase();
    if (fetchSite && fetchSite !== 'same-origin') {
      sendProxyJson(res, 403, { error: 'Cross-site proxy access is forbidden' });
      return;
    }

    const verifiedOrigin =
      isOriginAllowed(headerStr(req.headers.origin)) ??
      originFromReferer(headerStr(req.headers.referer));
    if (!verifiedOrigin) {
      sendProxyJson(res, 403, { error: 'Proxy access is restricted to the active YuzuOS origin' });
      return;
    }
    writeScopedCorsHeaders(verifiedOrigin, res);

    if (method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    if (parsedReq.pathname === YUZU_PROXY_SESSION_PATH || parsedReq.pathname === '/session') {
      if (method !== 'POST') {
        sendProxyJson(res, 405, { error: 'Use POST to establish a YuzuOS proxy session' });
        return;
      }
      const minted = mintProxySession(secret, verifiedOrigin, now(), tokenTtlMs);
      const secureFlag = verifiedOrigin.startsWith('https://') ? '; Secure' : '';
      res.setHeader(
        'Set-Cookie',
        `${YUZU_PROXY_COOKIE}=${minted.cookieVal}; Path=${YUZU_PROXY_PATH}; HttpOnly; SameSite=Strict${secureFlag}`,
      );
      sendProxyJson(res, 200, { token: minted.tokenVal, expiresAt: minted.exp });
      return;
    }

    const auth = verifyProxySession(req, secret, verifiedOrigin, method, now());
    if (!auth.ok) {
      sendProxyJson(res, 403, { error: auth.reason });
      return;
    }

    const clientIp = req.socket?.remoteAddress ?? 'local';
    if (!checkRateLimit(`sid:${auth.sid}`) || !checkRateLimit(`ip:${clientIp}`)) {
      res.setHeader('Retry-After', '60');
      sendProxyJson(res, 429, { error: 'YuzuOS proxy rate limit exceeded' });
      return;
    }

    const targetParam = parsedReq.searchParams.get('url');
    if (!targetParam) {
      sendProxyJson(res, 400, { error: 'Missing target "url" query parameter' });
      return;
    }

    const reqBody = await readBodyCapped(req, 4 * 1024 * 1024);
    if (reqBody === 'too-large') {
      sendProxyJson(res, 413, { error: 'Request payload exceeds proxy limit' });
      return;
    }

    let currentUrl = targetParam;
    let currentMethod = method;
    let currentBody: Uint8Array<ArrayBuffer> | null = reqBody;

    try {
      for (let hop = 0; hop <= maxRedirects; hop += 1) {
        const verdict = await validateProxyTarget(currentUrl, currentMethod, {
          ...(options.enabledCapabilities
            ? { enabledCapabilities: options.enabledCapabilities }
            : {}),
          ...(options.extraRules ? { extraRules: options.extraRules } : {}),
          ...(options.resolveDns ? { resolveDns: options.resolveDns } : {}),
        });
        if (!verdict.ok || !verdict.target || !verdict.rule) {
          sendProxyJson(res, verdict.status ?? 403, {
            error: verdict.reason ?? 'Blocked by proxy policy',
          });
          return;
        }
        const allowCookies = Boolean(verdict.rule.allowCookies);

        const upstreamHeaders = new Headers();
        for (const [k, rawV] of Object.entries(req.headers)) {
          const lower = k.toLowerCase();
          if (
            STRIP_REQ_HEADERS.has(lower) ||
            lower.startsWith('sec-fetch-') ||
            lower.startsWith('sec-ch-')
          ) {
            continue;
          }
          const v = headerStr(rawV);
          if (v !== undefined) upstreamHeaders.set(k, v);
        }
        if (allowCookies) {
          const cookie = headerStr(req.headers['x-kgx-proxy-cookie']);
          if (cookie) upstreamHeaders.set('Cookie', cookie);
        }
        const appleDefaults = defaultAppleOrigin(verdict.target.hostname);
        const proxyOrigin = headerStr(req.headers['x-kgx-proxy-origin']) ?? appleDefaults?.origin;
        const proxyReferer =
          headerStr(req.headers['x-kgx-proxy-referer']) ?? appleDefaults?.referer;
        if (proxyOrigin) upstreamHeaders.set('Origin', proxyOrigin);
        if (proxyReferer) upstreamHeaders.set('Referer', proxyReferer);
        if (!upstreamHeaders.has('User-Agent')) upstreamHeaders.set('User-Agent', DEFAULT_UA);

        const upstream = await fetchFn(verdict.target.toString(), {
          method: currentMethod,
          headers: upstreamHeaders,
          ...(currentBody !== null ? { body: currentBody } : {}),
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (upstream.status >= 300 && upstream.status < 400 && upstream.headers.get('location')) {
          if (hop === maxRedirects) {
            sendProxyJson(res, 502, { error: 'Upstream exceeded maximum allowed redirects' });
            return;
          }
          currentUrl = new URL(upstream.headers.get('location')!, verdict.target).toString();
          if (
            upstream.status === 303 ||
            ((upstream.status === 301 || upstream.status === 302) && currentMethod === 'POST')
          ) {
            currentMethod = 'GET';
            currentBody = null;
          }
          continue;
        }

        res.statusCode = upstream.status;
        upstream.headers.forEach((value, key) => {
          const lower = key.toLowerCase();
          if (STRIP_RES_HEADERS.has(lower) || lower.startsWith('access-control-')) return;
          res.setHeader(key, value);
        });
        if (allowCookies) {
          const cookiePairs = extractSetCookiePairs(upstream.headers);
          if (cookiePairs) res.setHeader('X-KGX-Proxy-Cookies', cookiePairs);
        }

        if (currentMethod === 'HEAD') {
          const len = upstream.headers.get('content-length');
          if (len) res.setHeader('Content-Length', len);
          res.end();
          return;
        }
        if (upstream.status === 204 || upstream.status === 205 || upstream.status === 304) {
          res.end();
          return;
        }

        const payload = await readResponseCapped(upstream, maxBodyBytes);
        if (payload === 'too-large') {
          sendProxyJson(res, 413, { error: 'Upstream response exceeded proxy size limit' });
          return;
        }
        res.setHeader('Content-Length', String(payload.byteLength));
        res.end(payload);
        return;
      }
    } catch (error) {
      sendProxyJson(res, 502, {
        error: `YuzuOS proxy upstream failed: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
  };

  return {
    handle,
    mintSessionForTest: (origin) => {
      const m = mintProxySession(secret, origin, now(), tokenTtlMs);
      return { cookie: `${YUZU_PROXY_COOKIE}=${m.cookieVal}`, token: m.tokenVal };
    },
  };
}

/** Vite plugin mounting the hardened YuzuOS network proxy on dev & preview servers. */
export function yuzuHardenedProxyPlugin(
  options: Omit<HardenedProxyOptions, 'allowedOrigins'> & {
    readonly allowedOrigins?: readonly string[];
    readonly port?: number;
  } = {},
): Plugin {
  const port = options.port ?? 5174;
  const allowedOrigins = options.allowedOrigins ?? [
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    `http://[::1]:${port}`,
  ];
  let currentProxy = createHardenedProxy({ ...options, allowedOrigins });
  return {
    name: 'yuzu-hardened-proxy',
    configureServer(server) {
      server.middlewares.use(YUZU_PROXY_PATH, (req, res) => {
        void currentProxy.handle(req, res);
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use(YUZU_PROXY_PATH, (req, res) => {
        void currentProxy.handle(req, res);
      });
    },
  };
}
