/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, describe, expect, it } from 'vitest';
import {
  ImmichClient,
  ResoMdClient,
  SYNC_PROXY_PATH,
  buildProxiedHeaders,
  extractResponseCookies,
  mergeCookieHeaders,
  resolveProxiedUrl,
  setDefaultSyncProxy,
} from '@kgx/desktop/programs';
import {
  installWasmCorsProxy,
  rewriteUrlForWasmProxy,
  shouldProxyExternalUrl,
} from '../src/cors-proxy.js';
import {
  handleSyncProxyRequest,
  kgxSyncProxyPlugin,
  type ProxyRequestLike,
  type ProxyResponseLike,
} from '../server/sync-proxy.js';

interface FakeResponseResult {
  readonly status: number;
  readonly headers: Headers;
  readonly body: Uint8Array;
}

async function invokeProxy(
  reqInit: {
    readonly method?: string;
    readonly url: string;
    readonly headers?: Record<string, string>;
    readonly body?: string | Uint8Array;
  },
  upstreamFetch: typeof fetch,
): Promise<FakeResponseResult> {
  const bodyChunks: readonly Uint8Array[] =
    reqInit.body === undefined
      ? []
      : [typeof reqInit.body === 'string' ? new TextEncoder().encode(reqInit.body) : reqInit.body];
  const req: ProxyRequestLike = {
    method: reqInit.method ?? 'GET',
    url: reqInit.url,
    headers: Object.fromEntries(
      Object.entries(reqInit.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
    ),
    async *[Symbol.asyncIterator]() {
      for (const chunk of bodyChunks) yield chunk;
    },
  };

  const outHeaders = new Headers();
  const chunks: Uint8Array[] = [];
  let statusCode = 200;

  const res: ProxyResponseLike = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    setHeader(name: string, value: string | number | readonly string[]) {
      outHeaders.set(name, Array.isArray(value) ? value.join(', ') : String(value));
      return this;
    },
    end(chunk?: string | Uint8Array) {
      if (chunk !== undefined) {
        chunks.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk);
      }
      return this;
    },
  };

  await handleSyncProxyRequest(req, res, upstreamFetch);

  const total = chunks.reduce((s, c) => s + c.byteLength, 0);
  const body = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    body.set(c, at);
    at += c.byteLength;
  }
  return { status: statusCode, headers: outHeaders, body };
}

/** Creates a browser-like `fetch` adapter routed through `handleSyncProxyRequest`. */
function createProxiedBrowserFetch(upstreamFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    const rawUrl = typeof input === 'string' ? input : input.toString();
    const hdrs: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => {
      hdrs[k] = v;
    });
    const out = await invokeProxy(
      {
        method: init?.method ?? 'GET',
        url: rawUrl,
        headers: { origin: 'http://localhost:5173', ...hdrs },
        ...(typeof init?.body === 'string' ? { body: init.body } : {}),
      },
      upstreamFetch,
    );
    return new Response(out.body as Uint8Array<ArrayBuffer>, {
      status: out.status,
      headers: out.headers,
    });
  };
}

afterEach(() => {
  setDefaultSyncProxy(undefined);
});

describe('Studio Vite dev/preview CORS & cookie sync proxy', () => {
  it('registers middleware on both dev and preview Vite servers', () => {
    const plugin = kgxSyncProxyPlugin();
    expect(plugin.name).toBe('kgx-sync-proxy');
    expect(typeof plugin.configureServer).toBe('function');
    expect(typeof plugin.configurePreviewServer).toBe('function');
  });

  it('answers OPTIONS preflight with permissive dev CORS headers and rejects non-http targets', async () => {
    const unusedFetch: typeof fetch = async () => new Response('should not call');

    const preflight = await invokeProxy(
      {
        method: 'OPTIONS',
        url: `${SYNC_PROXY_PATH}?url=${encodeURIComponent('https://idmsa.apple.com/appleauth/auth/signin/init')}`,
        headers: { origin: 'http://localhost:5173' },
      },
      unusedFetch,
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(preflight.headers.get('access-control-expose-headers')).toBe('*');

    const missing = await invokeProxy({ url: SYNC_PROXY_PATH }, unusedFetch);
    expect(missing.status).toBe(400);

    const badScheme = await invokeProxy(
      { url: `${SYNC_PROXY_PATH}?url=${encodeURIComponent('file:///etc/passwd')}` },
      unusedFetch,
    );
    expect(badScheme.status).toBe(400);
  });

  it('restores tunnelled Origin/Referer/Cookie headers, auto-applies Apple Origin, and exposes Set-Cookie via X-KGX-Proxy-Cookies', async () => {
    let seenUrl = '';
    let seenHeaders = new Headers();
    const upstreamFetch: typeof fetch = async (input, init) => {
      seenUrl = String(input);
      seenHeaders = new Headers(init?.headers);
      const h = new Headers({
        'Content-Type': 'application/json',
        'X-Apple-ID-Session-Id': 'apple-sess-99',
        scnt: 'scnt-77',
      });
      h.append('Set-Cookie', 'aasp=cookie123; Path=/; HttpOnly; Secure');
      h.append('Set-Cookie', 'X-APPLE-WEBAUTH-TOKEN=tok456; Domain=.icloud.com; Path=/');
      return new Response(JSON.stringify({ ok: true }), { status: 409, headers: h });
    };

    const res = await invokeProxy(
      {
        method: 'POST',
        url: `${SYNC_PROXY_PATH}?url=${encodeURIComponent('https://idmsa.apple.com/appleauth/auth/signin/complete')}`,
        headers: {
          origin: 'http://localhost:5173',
          'sec-fetch-site': 'same-origin',
          'x-kgx-proxy-cookie': 'aasp=prev',
          'x-kgx-proxy-origin': 'https://idmsa.apple.com',
          'x-kgx-proxy-referer': 'https://idmsa.apple.com/',
          'x-apple-widget-key': 'widget-key',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ accountName: 'user@icloud.com' }),
      },
      upstreamFetch,
    );

    expect(seenUrl).toBe('https://idmsa.apple.com/appleauth/auth/signin/complete');
    expect(seenHeaders.get('origin')).toBe('https://idmsa.apple.com');
    expect(seenHeaders.get('referer')).toBe('https://idmsa.apple.com/');
    expect(seenHeaders.get('cookie')).toBe('aasp=prev');
    expect(seenHeaders.get('x-apple-widget-key')).toBe('widget-key');
    expect(seenHeaders.get('sec-fetch-site')).toBeNull();
    expect(seenHeaders.get('x-kgx-proxy-cookie')).toBeNull();

    expect(res.status).toBe(409);
    expect(res.headers.get('x-apple-id-session-id')).toBe('apple-sess-99');
    expect(res.headers.get('scnt')).toBe('scnt-77');
    expect(res.headers.get('set-cookie')).toBeNull();
    const extracted = extractResponseCookies(res.headers);
    expect(extracted).toBe('aasp=cookie123; X-APPLE-WEBAUTH-TOKEN=tok456');
    expect(mergeCookieHeaders('aasp=old; keep=1', extracted)).toBe(
      'aasp=cookie123; keep=1; X-APPLE-WEBAUTH-TOKEN=tok456',
    );
  });

  it('streams binary media bytes intact and auto-routes Immich & ResoMD when default dev proxy is enabled', async () => {
    setDefaultSyncProxy(SYNC_PROXY_PATH);
    expect(resolveProxiedUrl('https://photos.example.com/api/server/ping')).toBe(
      `${SYNC_PROXY_PATH}?url=${encodeURIComponent('https://photos.example.com/api/server/ping')}`,
    );
    expect(resolveProxiedUrl('https://photos.example.com/api/server/ping', '')).toBe(
      'https://photos.example.com/api/server/ping',
    );
    expect(buildProxiedHeaders({ Cookie: 'a=1', Origin: 'https://www.icloud.com' })).toEqual({
      'X-KGX-Proxy-Cookie': 'a=1',
      'X-KGX-Proxy-Origin': 'https://www.icloud.com',
    });

    const pngStub = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const seenTargets: string[] = [];
    const upstreamFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      seenTargets.push(url);
      if (url.endsWith('/api/server/ping')) {
        expect(new Headers(init?.headers).get('x-api-key')).toBe('immich-secret');
        return new Response(JSON.stringify({ res: 'pong' }), { status: 200 });
      }
      if (url.endsWith('/api/server/about')) {
        return new Response(JSON.stringify({ version: '1.125.0' }), { status: 200 });
      }
      if (url.includes('/api/assets/a1/thumbnail')) {
        return new Response(pngStub, { status: 200, headers: { 'Content-Type': 'image/png' } });
      }
      if (url.endsWith('/v1/files/tree')) {
        expect(new Headers(init?.headers).get('authorization')).toBe('Bearer reso-token');
        return new Response(JSON.stringify([{ id: 'd1', name: 'Spec', type: 'document' }]), {
          status: 200,
        });
      }
      return new Response('not found', { status: 404 });
    };

    const browserFetch = createProxiedBrowserFetch(upstreamFetch);
    const immich = new ImmichClient({
      serverUrl: 'https://immich.home.arpa',
      apiKey: 'immich-secret',
      fetchFn: browserFetch,
    });
    expect(await immich.ping()).toEqual({ ok: true, version: '1.125.0' });
    const thumb = await immich.fetchAssetBytes('a1', 'thumbnail');
    expect(thumb.mime).toBe('image/png');
    expect(Array.from(thumb.bytes)).toEqual(Array.from(pngStub));

    const resomd = new ResoMdClient({
      serverUrl: 'https://api.resomd.com',
      token: 'reso-token',
      fetchFn: browserFetch,
    });
    const tree = await resomd.getTree();
    expect(tree).toHaveLength(1);
    expect(seenTargets).toContain('https://immich.home.arpa/api/server/ping');
    expect(seenTargets).toContain('https://api.resomd.com/v1/files/tree');
  });

  it('preserves upstream Content-Length on HEAD requests without forcing 0', async () => {
    const out = await invokeProxy(
      {
        method: 'HEAD',
        url: `${SYNC_PROXY_PATH}?url=${encodeURIComponent('https://live.metahub.space/poster/medium/tt15239678/img')}`,
        headers: { origin: 'http://localhost:5173' },
      },
      async () =>
        new Response(null, {
          status: 200,
          headers: { 'content-type': 'image/jpeg', 'content-length': '36376' },
        }),
    );

    expect(out.status).toBe(200);
    expect(out.headers.get('content-length')).toBe('36376');
    expect(out.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    expect(out.body.byteLength).toBe(0);
  });

  it('strips upstream CORP headers and handles 204 null-body responses cleanly', async () => {
    const out = await invokeProxy(
      {
        method: 'GET',
        url: `${SYNC_PROXY_PATH}?url=${encodeURIComponent('https://api.example.com/ping')}`,
        headers: { origin: 'http://localhost:5173' },
      },
      async () =>
        new Response(null, {
          status: 204,
          headers: { 'cross-origin-resource-policy': 'same-site' },
        }),
    );

    expect(out.status).toBe(204);
    expect(out.headers.get('cross-origin-resource-policy')).toBeNull();
    expect(out.headers.get('content-length')).toBeNull();
    expect(out.body.byteLength).toBe(0);
  });

  it('rewrites only non-loopback cross-origin http(s) URLs for WASM proxy mode', () => {
    const base = 'http://localhost:5173';
    expect(
      shouldProxyExternalUrl('https://query1.finance.yahoo.com/v8/finance/chart/AAPL', base),
    ).toBe(true);
    expect(
      shouldProxyExternalUrl('https://v3.sg.media-imdb.com/suggestion/s/subversion.json', base),
    ).toBe(true);
    expect(shouldProxyExternalUrl('https://m.media-amazon.com/images/M/test.jpg', base)).toBe(true);
    expect(shouldProxyExternalUrl('/fonts/manifest.json', base)).toBe(false);
    expect(shouldProxyExternalUrl('http://localhost:5173/api/local', base)).toBe(false);
    expect(shouldProxyExternalUrl('http://127.0.0.1:8096/Items', base)).toBe(false);
    expect(shouldProxyExternalUrl('/__kgx_proxy?url=https%3A%2F%2Fexample.com', base)).toBe(false);
    expect(shouldProxyExternalUrl('data:image/png;base64,abc', base)).toBe(false);
    expect(shouldProxyExternalUrl('blob:http://localhost:5173/123', base)).toBe(false);

    expect(rewriteUrlForWasmProxy('https://query1.finance.yahoo.com/v8/chart', base)).toBe(
      'http://localhost:5173/__kgx_proxy?url=https%3A%2F%2Fquery1.finance.yahoo.com%2Fv8%2Fchart',
    );
    expect(
      rewriteUrlForWasmProxy('https://live.metahub.space/poster/medium/tt15239678/img', `${base}/`),
    ).toBe(
      'http://localhost:5173/__kgx_proxy?url=https%3A%2F%2Flive.metahub.space%2Fposter%2Fmedium%2Ftt15239678%2Fimg',
    );
    expect(rewriteUrlForWasmProxy('/fonts/manifest.json', base)).toBe('/fonts/manifest.json');
  });

  it('intercepts cross-origin string and Request fetch calls in WASM mode without double-proxying', async () => {
    const seen: { url: string; method: string; mode: string }[] = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (input instanceof Request) {
        seen.push({ url: input.url, method: input.method, mode: input.mode });
      } else {
        seen.push({
          url: typeof input === 'string' ? input : input.toString(),
          method: init?.method ?? 'GET',
          mode: init?.mode ?? 'cors',
        });
      }
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const uninstall = installWasmCorsProxy(SYNC_PROXY_PATH, 'http://localhost:5173');
    try {
      await globalThis.fetch('https://query1.finance.yahoo.com/v8/finance/chart/AAPL');
      // Shape matching kgx_web's FetchHttpClient::send (passes a web_sys::Request instance).
      await globalThis.fetch(
        new Request('https://live.metahub.space/poster/medium/tt15239678/img', {
          method: 'GET',
          credentials: 'same-origin',
          redirect: 'follow',
        }),
      );
      await globalThis.fetch(
        new Request('https://api.example.com/submit', { method: 'POST', body: '{}' }),
        { method: 'GET' },
      );
      await globalThis.fetch(new Request('https://api.example.com/nocors', { mode: 'no-cors' }));
      await globalThis.fetch('/fonts/manifest.json');
      await globalThis.fetch('http://localhost:5173/__kgx_proxy?url=https%3A%2F%2Fexample.com');
    } finally {
      uninstall();
      globalThis.fetch = origFetch;
    }

    expect(seen).toEqual([
      {
        url: 'http://localhost:5173/__kgx_proxy?url=https%3A%2F%2Fquery1.finance.yahoo.com%2Fv8%2Ffinance%2Fchart%2FAAPL',
        method: 'GET',
        mode: 'cors',
      },
      {
        url: 'http://localhost:5173/__kgx_proxy?url=https%3A%2F%2Flive.metahub.space%2Fposter%2Fmedium%2Ftt15239678%2Fimg',
        method: 'GET',
        mode: 'cors',
      },
      {
        url: 'http://localhost:5173/__kgx_proxy?url=https%3A%2F%2Fapi.example.com%2Fsubmit',
        method: 'GET',
        mode: 'cors',
      },
      {
        url: 'http://localhost:5173/__kgx_proxy?url=https%3A%2F%2Fapi.example.com%2Fnocors',
        method: 'GET',
        mode: 'same-origin',
      },
      { url: '/fonts/manifest.json', method: 'GET', mode: 'cors' },
      {
        url: 'http://localhost:5173/__kgx_proxy?url=https%3A%2F%2Fexample.com',
        method: 'GET',
        mode: 'cors',
      },
    ]);
  });
});
