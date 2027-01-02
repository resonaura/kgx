/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  createHardenedProxy,
  YUZU_PROXY_COOKIE,
  YUZU_PROXY_PATH,
  YUZU_PROXY_SESSION_PATH,
  YUZU_PROXY_TOKEN_HEADER,
  type ProxyRequestLike,
  type ProxyResponseLike,
} from '../server/proxy.js';
import { isBlockedIpAddress, validateProxyTarget } from '../server/proxy-policy.js';

const ORIGIN = 'http://localhost:5174';

async function callProxy(
  handle: (req: ProxyRequestLike, res: ProxyResponseLike) => Promise<void>,
  reqInit: {
    readonly method?: string;
    readonly url: string;
    readonly headers?: Record<string, string>;
    readonly body?: string;
  },
) {
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(reqInit.headers ?? {})) headers[k.toLowerCase()] = v;
  const req: ProxyRequestLike = {
    method: reqInit.method ?? 'GET',
    url: reqInit.url,
    headers,
    socket: { remoteAddress: '127.0.0.1' },
    async *[Symbol.asyncIterator]() {
      if (reqInit.body !== undefined) yield new TextEncoder().encode(reqInit.body);
    },
  };
  let status = 200;
  const outHeaders = new Headers();
  const chunks: Uint8Array[] = [];
  const res: ProxyResponseLike = {
    get statusCode() {
      return status;
    },
    set statusCode(code) {
      status = code;
    },
    setHeader(name, val) {
      outHeaders.set(name, Array.isArray(val) ? val.join(', ') : String(val));
      return this;
    },
    end(chunk) {
      if (chunk !== undefined) {
        chunks.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk);
      }
      return this;
    },
  };
  await handle(req, res);
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return { status, headers: outHeaders, text: new TextDecoder().decode(bytes), bytes };
}

describe('YuzuOS hardened anti-abuse network proxy', () => {
  it('blocks private, loopback, link-local, metadata, and IPv4-mapped SSRF addresses', () => {
    for (const bad of [
      '127.0.0.1',
      '10.0.0.5',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '::1',
      'fc00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
    ]) {
      expect(isBlockedIpAddress(bad)).toBe(true);
    }
    expect(isBlockedIpAddress('1.1.1.1')).toBe(false);
    expect(isBlockedIpAddress('104.18.2.1')).toBe(false);
    expect(isBlockedIpAddress('2606:4700::1111')).toBe(false);
  });

  it('rejects arbitrary non-allowlisted hosts, non-HTTPS, custom ports, and DNS rebinding', async () => {
    const publicDns = async () => ['104.18.2.1'];
    const evilRebindDns = async () => ['169.254.169.254'];

    expect(
      (await validateProxyTarget('https://evil.example.org/data', 'GET', { resolveDns: publicDns }))
        .ok,
    ).toBe(false);
    expect(
      (
        await validateProxyTarget('http://v3-cinemeta.strem.io/catalog.json', 'GET', {
          resolveDns: publicDns,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await validateProxyTarget('https://v3-cinemeta.strem.io:8443/catalog.json', 'GET', {
          resolveDns: publicDns,
        })
      ).ok,
    ).toBe(false);
    expect(
      (await validateProxyTarget('https://1.1.1.1/', 'GET', { resolveDns: publicDns })).ok,
    ).toBe(false);
    expect(
      (
        await validateProxyTarget('https://v3-cinemeta.strem.io/x', 'POST', {
          resolveDns: publicDns,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await validateProxyTarget('https://v3-cinemeta.strem.io/x', 'GET', {
          resolveDns: evilRebindDns,
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await validateProxyTarget('https://v3-cinemeta.strem.io/catalog/movie/top.json', 'GET', {
          resolveDns: publicDns,
        })
      ).ok,
    ).toBe(true);
  });

  it('blocks requests from outside YuzuOS (foreign origin, missing session cookie/token, or cross-site fetch)', async () => {
    const proxy = createHardenedProxy({
      allowedOrigins: [ORIGIN],
      resolveDns: async () => ['104.18.2.1'],
      fetchFn: async () => new Response('{"ok":true}', { status: 200 }),
    });
    const target = `${YUZU_PROXY_PATH}?url=${encodeURIComponent('https://v3-cinemeta.strem.io/catalog/movie/top.json')}`;

    // Raw curl (no origin, no token)
    expect((await callProxy(proxy.handle, { url: target })).status).toBe(403);
    // Foreign website origin
    expect(
      (await callProxy(proxy.handle, { url: target, headers: { origin: 'https://attacker.tld' } }))
        .status,
    ).toBe(403);
    // Cross-site Fetch Metadata
    expect(
      (
        await callProxy(proxy.handle, {
          url: target,
          headers: { origin: ORIGIN, 'sec-fetch-site': 'cross-site' },
        })
      ).status,
    ).toBe(403);

    // Mint real session from valid YuzuOS origin
    const sessionRes = await callProxy(proxy.handle, {
      method: 'POST',
      url: YUZU_PROXY_SESSION_PATH,
      headers: { origin: ORIGIN, 'sec-fetch-site': 'same-origin' },
    });
    expect(sessionRes.status).toBe(200);
    const setCookie = sessionRes.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain(`${YUZU_PROXY_COOKIE}=`);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    const cookiePair = setCookie.split(';')[0]!;
    const { token } = JSON.parse(sessionRes.text) as { token: string };

    // Cookie alone without token header fails for fetch
    expect(
      (
        await callProxy(proxy.handle, {
          url: target,
          headers: { origin: ORIGIN, 'sec-fetch-site': 'same-origin', cookie: cookiePair },
        })
      ).status,
    ).toBe(403);

    // Token alone without HttpOnly cookie fails
    expect(
      (
        await callProxy(proxy.handle, {
          url: target,
          headers: {
            origin: ORIGIN,
            'sec-fetch-site': 'same-origin',
            [YUZU_PROXY_TOKEN_HEADER]: token,
          },
        })
      ).status,
    ).toBe(403);

    // Both valid cookie + matching token + same-origin succeeds
    const ok = await callProxy(proxy.handle, {
      url: target,
      headers: {
        origin: ORIGIN,
        'sec-fetch-site': 'same-origin',
        cookie: cookiePair,
        [YUZU_PROXY_TOKEN_HEADER]: token,
      },
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(ok.text).toBe('{"ok":true}');
  });

  it('blocks open-redirect SSRF attacks and enforces rate limit and max response size', async () => {
    const proxy = createHardenedProxy({
      allowedOrigins: [ORIGIN],
      maxRequestsPerMinute: 3,
      maxBodyBytes: 32,
      resolveDns: async () => ['104.18.2.1'],
      fetchFn: async (input) => {
        const u = String(input);
        if (u.includes('redirect-evil')) {
          return new Response(null, {
            status: 302,
            headers: { Location: 'https://evil-private.tld/steal' },
          });
        }
        if (u.includes('huge')) {
          return new Response('x'.repeat(100), { status: 200 });
        }
        return new Response('ok', { status: 200 });
      },
    });
    const { cookie, token } = proxy.mintSessionForTest(ORIGIN);
    const authHeaders = {
      origin: ORIGIN,
      'sec-fetch-site': 'same-origin',
      cookie,
      [YUZU_PROXY_TOKEN_HEADER]: token,
    };

    const redir = await callProxy(proxy.handle, {
      url: `${YUZU_PROXY_PATH}?url=${encodeURIComponent('https://v3-cinemeta.strem.io/redirect-evil')}`,
      headers: authHeaders,
    });
    expect(redir.status).toBe(403);

    const huge = await callProxy(proxy.handle, {
      url: `${YUZU_PROXY_PATH}?url=${encodeURIComponent('https://v3-cinemeta.strem.io/huge')}`,
      headers: authHeaders,
    });
    expect(huge.status).toBe(413);

    const third = await callProxy(proxy.handle, {
      url: `${YUZU_PROXY_PATH}?url=${encodeURIComponent('https://v3-cinemeta.strem.io/ok')}`,
      headers: authHeaders,
    });
    expect(third.status).toBe(200);

    // 4th request within 60s window hits rate limit
    const limited = await callProxy(proxy.handle, {
      url: `${YUZU_PROXY_PATH}?url=${encodeURIComponent('https://v3-cinemeta.strem.io/ok')}`,
      headers: authHeaders,
    });
    expect(limited.status).toBe(429);
  });
});
