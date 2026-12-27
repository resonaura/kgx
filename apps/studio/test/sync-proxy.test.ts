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
});
