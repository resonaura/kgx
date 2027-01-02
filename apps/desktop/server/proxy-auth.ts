/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { ProxyRequestLike, ProxyResponseLike } from './proxy.js';

export const YUZU_PROXY_PATH = '/__yuzu_proxy';
export const YUZU_PROXY_SESSION_PATH = '/__yuzu_proxy/session';
export const YUZU_PROXY_COOKIE = 'yuzu_ps';
export const YUZU_PROXY_TOKEN_HEADER = 'x-yuzu-proxy-token';

const encoder = new TextEncoder();

export function headerStr(value: string | string[] | undefined): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.length > 0) return value.join(', ');
  return undefined;
}

export function parseCookies(raw: string | undefined): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  if (!raw) return map;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    map.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
  }
  return map;
}

export function signHmac(secret: Buffer, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function mintProxySession(
  secret: Buffer,
  origin: string,
  nowMs: number,
  ttlMs: number,
): {
  readonly sid: string;
  readonly exp: number;
  readonly cookieVal: string;
  readonly tokenVal: string;
} {
  const sid = randomBytes(16).toString('base64url');
  const exp = nowMs + ttlMs;
  const normOrigin = origin.toLowerCase();
  const cookieVal = `${sid}.${signHmac(secret, `cookie:${sid}:${normOrigin}`)}`;
  const tokenVal = `${sid}.${exp}.${signHmac(secret, `tok:${sid}:${exp}:${normOrigin}`)}`;
  return { sid, exp, cookieVal, tokenVal };
}

export function verifyProxySession(
  req: ProxyRequestLike,
  secret: Buffer,
  origin: string,
  method: string,
  nowMs: number,
): { readonly ok: true; readonly sid: string } | { readonly ok: false; readonly reason: string } {
  const cookies = parseCookies(headerStr(req.headers.cookie));
  const rawCookie = cookies.get(YUZU_PROXY_COOKIE);
  if (!rawCookie) return { ok: false, reason: 'Missing YuzuOS session cookie' };
  const dot = rawCookie.indexOf('.');
  if (dot <= 0) return { ok: false, reason: 'Malformed YuzuOS session cookie' };
  const cookieSid = rawCookie.slice(0, dot);
  const cookieMac = rawCookie.slice(dot + 1);
  const expectedCookieMac = signHmac(secret, `cookie:${cookieSid}:${origin.toLowerCase()}`);
  if (!safeEqual(cookieMac, expectedCookieMac)) {
    return { ok: false, reason: 'Invalid YuzuOS session cookie signature' };
  }

  const token = headerStr(req.headers[YUZU_PROXY_TOKEN_HEADER]);
  if (!token) {
    const dest = headerStr(req.headers['sec-fetch-dest'])?.toLowerCase();
    const site = headerStr(req.headers['sec-fetch-site'])?.toLowerCase();
    if (
      (method === 'GET' || method === 'HEAD') &&
      site === 'same-origin' &&
      (dest === 'image' || dest === 'video' || dest === 'audio')
    ) {
      return { ok: true, sid: cookieSid };
    }
    return { ok: false, reason: 'Missing YuzuOS capability token header' };
  }

  const parts = token.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'Malformed capability token' };
  const [tokSid = '', expStr = '', tokMac = ''] = parts;
  if (!safeEqual(tokSid, cookieSid)) {
    return { ok: false, reason: 'Capability token does not match active YuzuOS session' };
  }
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < nowMs) {
    return { ok: false, reason: 'YuzuOS session token expired' };
  }
  const expectedTokMac = signHmac(secret, `tok:${tokSid}:${exp}:${origin.toLowerCase()}`);
  if (!safeEqual(tokMac, expectedTokMac)) {
    return { ok: false, reason: 'Invalid capability token signature' };
  }
  return { ok: true, sid: cookieSid };
}

export function extractSetCookiePairs(headers: Headers): string | null {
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

export function defaultAppleOrigin(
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
  return null;
}

export async function readBodyCapped(
  req: ProxyRequestLike,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer> | null | 'too-large'> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of req) {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    total += bytes.byteLength;
    if (total > maxBytes) return 'too-large';
    chunks.push(bytes);
  }
  if (total === 0) return null;
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

export async function readResponseCapped(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array | 'too-large'> {
  const lenHeader = response.headers.get('content-length');
  if (lenHeader && Number(lenHeader) > maxBytes) return 'too-large';
  const body = response.body;
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return 'too-large';
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

export function sendProxyJson(
  res: ProxyResponseLike,
  status: number,
  body: Record<string, unknown>,
): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function writeScopedCorsHeaders(origin: string, res: ProxyResponseLike): void {
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    `Content-Type, Accept, Authorization, ${YUZU_PROXY_TOKEN_HEADER}, X-Apple-Widget-Key, X-Apple-ID-Session-Id, scnt, X-KGX-Proxy-Cookie, X-KGX-Proxy-Origin, X-KGX-Proxy-Referer`,
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'X-KGX-Proxy-Cookies, Content-Type, Content-Length',
  );
}
