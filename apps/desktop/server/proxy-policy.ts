/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export type ProxyCapability = 'cinema' | 'stocks' | 'weather' | 'maps' | 'music' | 'fonts' | 'sync';

export interface HostRule {
  readonly capability: ProxyCapability;
  /** Exact hostname or `*.suffix` wildcard (single or multi subdomain, never apex alone). */
  readonly pattern: string;
  readonly methods: readonly string[];
  /** Whether upstream `Set-Cookie` may be returned via `X-KGX-Proxy-Cookies`. */
  readonly allowCookies?: boolean;
}

const READ_METHODS = ['GET', 'HEAD'] as const;
const SYNC_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/**
 * Curated allowlist of upstream hosts strictly required by built-in YuzuOS OS apps.
 * Any hostname not matching a rule here is rejected with HTTP 403 so the proxy can never
 * be abused as an open relay for arbitrary third-party destinations.
 */
export const YUZU_PROXY_ALLOWLIST: readonly HostRule[] = [
  // Cinema & Media metadata / artwork
  { capability: 'cinema', pattern: 'v3-cinemeta.strem.io', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'cinemeta-catalogs.strem.io', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'cinemeta-live.strem.io', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'live.metahub.space', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'images.metahub.space', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'v3.sg.media-imdb.com', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'm.media-amazon.com', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'query.wikidata.org', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'en.wikipedia.org', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'upload.wikimedia.org', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'itunes.apple.com', methods: READ_METHODS },
  { capability: 'cinema', pattern: '*.mzstatic.com', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'api.kinocheck.com', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'i.ytimg.com', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'img.youtube.com', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'rss.applemarketingtools.com', methods: READ_METHODS },
  { capability: 'cinema', pattern: 'get.geojs.io', methods: READ_METHODS },

  // Stocks & FX rates
  { capability: 'stocks', pattern: 'query1.finance.yahoo.com', methods: READ_METHODS },
  { capability: 'stocks', pattern: 'query2.finance.yahoo.com', methods: READ_METHODS },
  { capability: 'stocks', pattern: 'api.exchange.coinbase.com', methods: READ_METHODS },
  { capability: 'stocks', pattern: 'api.frankfurter.dev', methods: READ_METHODS },
  { capability: 'stocks', pattern: 'open.er-api.com', methods: READ_METHODS },
  { capability: 'stocks', pattern: 'api.twelvedata.com', methods: READ_METHODS },

  // Weather & Air Quality
  { capability: 'weather', pattern: 'api.open-meteo.com', methods: READ_METHODS },
  { capability: 'weather', pattern: 'air-quality-api.open-meteo.com', methods: READ_METHODS },
  { capability: 'weather', pattern: 'geocoding-api.open-meteo.com', methods: READ_METHODS },

  // Maps, Tiles, Geocoding & Routing
  { capability: 'maps', pattern: 'nominatim.openstreetmap.org', methods: READ_METHODS },
  { capability: 'maps', pattern: 'photon.komoot.io', methods: READ_METHODS },
  { capability: 'maps', pattern: 'tiles.openfreemap.org', methods: READ_METHODS },
  { capability: 'maps', pattern: 'tiles.mapterhorn.com', methods: READ_METHODS },
  { capability: 'maps', pattern: 'tiles.openwaters.io', methods: READ_METHODS },
  { capability: 'maps', pattern: 'router.project-osrm.org', methods: READ_METHODS },
  { capability: 'maps', pattern: 'routing.openstreetmap.de', methods: READ_METHODS },
  { capability: 'maps', pattern: 'valhalla1.openstreetmap.de', methods: READ_METHODS },
  { capability: 'maps', pattern: 'server.arcgisonline.com', methods: READ_METHODS },

  // Music, Radio & Lyrics
  { capability: 'music', pattern: '*.api.radio-browser.info', methods: READ_METHODS },
  { capability: 'music', pattern: 'lrclib.net', methods: READ_METHODS },
  { capability: 'music', pattern: 'ice2.somafm.com', methods: READ_METHODS },
  { capability: 'music', pattern: 'icecast.radiofrance.fr', methods: READ_METHODS },

  // Web Fonts
  { capability: 'fonts', pattern: 'fonts.googleapis.com', methods: READ_METHODS },
  { capability: 'fonts', pattern: 'fonts.gstatic.com', methods: READ_METHODS },

  // Account Sync (Apple iCloud SRP/CloudKit, ResoMD)
  { capability: 'sync', pattern: 'idmsa.apple.com', methods: SYNC_METHODS, allowCookies: true },
  { capability: 'sync', pattern: 'setup.icloud.com', methods: SYNC_METHODS, allowCookies: true },
  { capability: 'sync', pattern: '*.icloud.com', methods: SYNC_METHODS, allowCookies: true },
  {
    capability: 'sync',
    pattern: '*.icloud-content.com',
    methods: READ_METHODS,
    allowCookies: true,
  },
  { capability: 'sync', pattern: 'api.resomd.com', methods: SYNC_METHODS },
];

export function matchesHostPattern(hostname: string, pattern: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  const pat = pattern.toLowerCase();
  if (pat.startsWith('*.')) {
    const suffix = pat.slice(1); // `.example.com`
    return host.endsWith(suffix) && host.length > suffix.length;
  }
  return host === pat;
}

export function findAllowlistRule(
  hostname: string,
  method: string,
  enabledCapabilities?: ReadonlySet<ProxyCapability>,
  extraRules: readonly HostRule[] = [],
): HostRule | null {
  const upper = method.toUpperCase();
  for (const rule of [...YUZU_PROXY_ALLOWLIST, ...extraRules]) {
    if (enabledCapabilities && !enabledCapabilities.has(rule.capability)) continue;
    if (!matchesHostPattern(hostname, rule.pattern)) continue;
    if (!rule.methods.includes(upper)) continue;
    return rule;
  }
  return null;
}

function parseIpv4(ip: string): readonly [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return null;
  return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
}

/**
 * Returns `true` for any non-public / private / loopback / link-local / metadata / multicast IP.
 * Protects against SSRF targeting localhost, LAN devices, or cloud metadata (`169.254.169.254`).
 */
export function isBlockedIpAddress(rawIp: string): boolean {
  const ip =
    rawIp
      .trim()
      .toLowerCase()
      .replace(/^\[|\]$/g, '')
      .split('%')[0] ?? '';
  const family = isIP(ip);
  if (family === 4) {
    const v4 = parseIpv4(ip);
    if (!v4) return true;
    const [a, b, c] = v4;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return true; // Link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // Private 172.16.0.0/12
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
    if (a === 192 && b === 168) return true; // Private 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }
  if (family === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (isIP(mapped) === 4) return isBlockedIpAddress(mapped);
      // Hex form e.g. ::ffff:7f00:1
      const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped);
      if (hex) {
        const hi = Number.parseInt(hex[1]!, 16);
        const lo = Number.parseInt(hex[2]!, 16);
        return isBlockedIpAddress(`${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`);
      }
      return true;
    }
    const firstHextet = Number.parseInt(ip.split(':')[0] || '0', 16);
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstHextet & 0xff00) === 0xff00) return true; // ff00::/8 multicast
    return false;
  }
  return true;
}

export type DnsResolver = (hostname: string) => Promise<readonly string[]>;

export const defaultDnsResolver: DnsResolver = async (hostname) => {
  const records = await lookup(hostname, { all: true, verbatim: true });
  return records.map((r) => r.address);
};

export interface TargetValidationResult {
  readonly ok: boolean;
  readonly status?: number;
  readonly reason?: string;
  readonly target?: URL;
  readonly rule?: HostRule;
}

/**
 * Validates a proposed proxy target URL against scheme, port, credentials, IP-literal ban,
 * capability host allowlist, and live DNS resolution against SSRF private IP ranges.
 */
export async function validateProxyTarget(
  rawUrl: string,
  method: string,
  options: {
    readonly enabledCapabilities?: ReadonlySet<ProxyCapability>;
    readonly extraRules?: readonly HostRule[];
    readonly resolveDns?: DnsResolver;
  } = {},
): Promise<TargetValidationResult> {
  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return { ok: false, status: 400, reason: 'Invalid target URL' };
  }
  if (target.protocol !== 'https:') {
    return { ok: false, status: 403, reason: 'Only HTTPS upstream targets are permitted' };
  }
  if (target.username || target.password) {
    return { ok: false, status: 403, reason: 'Embedded URL credentials are forbidden' };
  }
  if (target.port !== '' && target.port !== '443') {
    return { ok: false, status: 403, reason: 'Only standard HTTPS port 443 is permitted' };
  }
  const hostname = target.hostname.toLowerCase();
  if (!hostname || isIP(hostname.replace(/^\[|\]$/g, '')) !== 0) {
    return { ok: false, status: 403, reason: 'Direct IP targets are forbidden' };
  }

  const rule = findAllowlistRule(hostname, method, options.enabledCapabilities, options.extraRules);
  if (!rule) {
    return {
      ok: false,
      status: 403,
      reason: `Host "${hostname}" with method ${method.toUpperCase()} is outside the YuzuOS proxy allowlist`,
    };
  }

  const resolver = options.resolveDns ?? defaultDnsResolver;
  let ips: readonly string[];
  try {
    ips = await resolver(hostname);
  } catch {
    return { ok: false, status: 502, reason: `DNS lookup failed for "${hostname}"` };
  }
  if (ips.length === 0 || ips.some(isBlockedIpAddress)) {
    return {
      ok: false,
      status: 403,
      reason: `Target "${hostname}" resolved to a private or non-routable address`,
    };
  }

  return { ok: true, target, rule };
}
