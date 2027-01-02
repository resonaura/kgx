/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  YUZU_PROXY_PATH,
  YUZU_PROXY_SESSION_PATH,
  YUZU_PROXY_TOKEN_HEADER,
} from '../server/proxy-auth.js';
import {
  installHardenedWasmProxy,
  rewriteUrlForHardenedProxy,
  shouldProxyWasmUrl,
} from '../src/web-proxy.js';

describe('WASM hardened proxy client', () => {
  it('rewrites only non-loopback cross-origin URLs into absolute same-origin proxy URLs', () => {
    const base = 'http://localhost:5174';
    expect(shouldProxyWasmUrl('https://v3-cinemeta.strem.io/catalog/movie/top.json', base)).toBe(
      true,
    );
    expect(shouldProxyWasmUrl('/fonts/manifest.json', base)).toBe(false);
    expect(shouldProxyWasmUrl('http://127.0.0.1:4174/__yuzu_dev/status', base)).toBe(false);
    expect(shouldProxyWasmUrl('data:image/png;base64,abc', base)).toBe(false);
    expect(
      rewriteUrlForHardenedProxy('https://live.metahub.space/poster/medium/tt1/img', base),
    ).toBe(
      `http://localhost:5174${YUZU_PROXY_PATH}?url=https%3A%2F%2Flive.metahub.space%2Fposter%2Fmedium%2Ftt1%2Fimg`,
    );
  });

  it('mints a session token and attaches X-Yuzu-Proxy-Token to both string and Request fetches', async () => {
    const calls: { url: string; method: string; token: string | null }[] = [];
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = input instanceof Request ? input.method : (init?.method ?? 'GET');
      if (url.endsWith(YUZU_PROXY_SESSION_PATH)) {
        return new Response(
          JSON.stringify({ token: 'sid1.9999999999999.mac', expiresAt: Date.now() + 600_000 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const headers = input instanceof Request ? input.headers : new Headers(init?.headers);
      calls.push({ url, method, token: headers.get(YUZU_PROXY_TOKEN_HEADER) });
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const uninstall = await installHardenedWasmProxy(YUZU_PROXY_PATH, 'http://localhost:5174');
    try {
      await globalThis.fetch('https://v3-cinemeta.strem.io/catalog/movie/top.json');
      // kgx_web FetchHttpClient passes a Request instance pointing at an already-rewritten proxy URL
      await globalThis.fetch(
        new Request(
          `http://localhost:5174${YUZU_PROXY_PATH}?url=${encodeURIComponent('https://live.metahub.space/poster/medium/tt1/img')}`,
        ),
      );
      await globalThis.fetch('/fonts/manifest.json');
    } finally {
      uninstall();
      globalThis.fetch = origFetch;
    }

    expect(calls).toEqual([
      {
        url: `http://localhost:5174${YUZU_PROXY_PATH}?url=https%3A%2F%2Fv3-cinemeta.strem.io%2Fcatalog%2Fmovie%2Ftop.json`,
        method: 'GET',
        token: 'sid1.9999999999999.mac',
      },
      {
        url: `http://localhost:5174${YUZU_PROXY_PATH}?url=https%3A%2F%2Flive.metahub.space%2Fposter%2Fmedium%2Ftt1%2Fimg`,
        method: 'GET',
        token: 'sid1.9999999999999.mac',
      },
      {
        url: '/fonts/manifest.json',
        method: 'GET',
        token: null,
      },
    ]);
  });
});
