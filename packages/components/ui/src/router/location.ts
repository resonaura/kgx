/*
 * KazumiGX.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

/** Normalized cross-platform navigation location inside a KGX application. */
export interface RouterLocation {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
  readonly state?: unknown;
  readonly key: string;
}

/** Input accepted by `router.navigate(...)`, links, and deep-link handlers. */
export type RouteTo =
  | string
  | {
      readonly pathname?: string;
      readonly search?: string;
      readonly hash?: string;
    };

export interface ParsedRouteLocation {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

export interface RouteMatch<TParams = Record<string, string>> {
  readonly params: TParams;
  readonly pathname: string;
  readonly pattern: string;
  readonly score: number;
}

/** Normalizes slashes and removes redundant trailing slashes except on `'/'`. */
export function normalizePathname(pathname: string): string {
  const trimmed = pathname.trim();
  if (!trimmed) return '/';
  const collapsed = trimmed.replace(/\/{2,}/g, '/');
  const withLeading = collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
  if (withLeading.length > 1 && withLeading.endsWith('/')) {
    return withLeading.slice(0, -1);
  }
  return withLeading;
}

function normalizeSearch(search: string | undefined): string {
  if (!search) return '';
  const trimmed = search.trim();
  if (!trimmed || trimmed === '?') return '';
  return trimmed.startsWith('?') ? trimmed : `?${trimmed}`;
}

function normalizeHash(hash: string | undefined): string {
  if (!hash) return '';
  const trimmed = hash.trim();
  if (!trimmed || trimmed === '#') return '';
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

function resolveRelativePathname(basePathname: string, relativePath: string): string {
  const isAbs = relativePath.startsWith('/');
  const result = isAbs ? [] : normalizePathname(basePathname).split('/').filter(Boolean);
  if (!isAbs && !basePathname.trim().endsWith('/')) {
    result.pop();
  }
  for (const seg of relativePath.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') result.pop();
    else result.push(seg);
  }
  return `/${result.join('/')}`;
}

function stripSchemeAndAuthority(raw: string): string {
  const schemeMatch = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#]*)(.*)$/.exec(raw);
  if (!schemeMatch) return raw;
  const rest = schemeMatch[2] ?? '';
  return rest.length > 0 ? rest : '/';
}

/**
 * Parses a route target string, partial location object, or deep-link URL (`kgx://...`, `https://...`)
 * without relying on browser `window` globals.
 */
export function parseLocationInput(to: RouteTo, basePathname = '/'): ParsedRouteLocation {
  if (typeof to !== 'string') {
    return {
      pathname:
        to.pathname !== undefined
          ? normalizePathname(resolveRelativePathname(basePathname, to.pathname))
          : normalizePathname(basePathname),
      search: normalizeSearch(to.search),
      hash: normalizeHash(to.hash),
    };
  }

  const stripped = stripSchemeAndAuthority(to.trim());
  if (!stripped) {
    return { pathname: normalizePathname(basePathname), search: '', hash: '' };
  }

  let working = stripped;
  let hash = '';
  const hashIdx = working.indexOf('#');
  if (hashIdx >= 0) {
    hash = normalizeHash(working.slice(hashIdx));
    working = working.slice(0, hashIdx);
  }

  let search = '';
  const searchIdx = working.indexOf('?');
  if (searchIdx >= 0) {
    search = normalizeSearch(working.slice(searchIdx));
    working = working.slice(0, searchIdx);
  }

  const pathname = working.length
    ? normalizePathname(resolveRelativePathname(basePathname, working))
    : normalizePathname(basePathname);

  return { pathname, search, hash };
}

/** Serializes a location back into a canonical `/path?query#hash` string. */
export function formatLocation(location: ParsedRouteLocation): string {
  return `${normalizePathname(location.pathname)}${normalizeSearch(location.search)}${normalizeHash(location.hash)}`;
}

/** Parses query parameters (`?a=1&b=2`) into a flat string map. */
export function parseSearch(search: string): Readonly<Record<string, string>> {
  const normalized = normalizeSearch(search);
  if (!normalized) return {};
  const params = new URLSearchParams(normalized.slice(1));
  const out: Record<string, string> = {};
  for (const [key, value] of params.entries()) {
    out[key] = value;
  }
  return out;
}

/** Serializes a record of query parameters into `'?k=v&...'` or `''` if empty. */
export function stringifySearch(
  params: Readonly<Record<string, string | null | undefined>>,
): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined) {
      sp.set(key, value);
    }
  }
  const encoded = sp.toString();
  return encoded ? `?${encoded}` : '';
}

/** Merges a partial patch onto an existing query string (`null`/`undefined` deletes keys). */
export function updateSearch(
  currentSearch: string,
  patch: Readonly<Record<string, string | null | undefined>>,
): string {
  const sp = new URLSearchParams(normalizeSearch(currentSearch).slice(1));
  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === undefined) {
      sp.delete(key);
    } else {
      sp.set(key, value);
    }
  }
  const encoded = sp.toString();
  return encoded ? `?${encoded}` : '';
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Matches a pathname against a route pattern supporting exact segments, `:param`, and `*` wildcards.
 * Returns specificity `score` so routes rank predictably regardless of declaration order.
 */
export function matchRoutePath(pattern: string, pathname: string): RouteMatch | null {
  const normalizedPath = normalizePathname(pathname);
  const rawPattern = pattern.trim();

  if (rawPattern === '*') {
    return {
      params: { '*': normalizedPath.slice(1) },
      pathname: normalizedPath,
      pattern: rawPattern,
      score: 0,
    };
  }

  const normalizedPattern = normalizePathname(rawPattern);
  if (normalizedPattern === '/' && normalizedPath === '/') {
    return { params: {}, pathname: '/', pattern: rawPattern, score: 1000 };
  }

  const patternSegs = normalizedPattern.split('/').filter(Boolean);
  const pathSegs = normalizedPath.split('/').filter(Boolean);
  const params: Record<string, string> = {};
  let score = 0;

  for (let i = 0; i < patternSegs.length; i++) {
    const pSeg = patternSegs[i]!;
    if (pSeg === '*') {
      params['*'] = pathSegs.slice(i).map(safeDecode).join('/');
      score += 1;
      return { params, pathname: normalizedPath, pattern: rawPattern, score };
    }
    const vSeg = pathSegs[i];
    if (vSeg === undefined) return null;
    if (pSeg.startsWith(':') && pSeg.length > 1) {
      params[pSeg.slice(1)] = safeDecode(vSeg);
      score += 5;
    } else if (pSeg === vSeg) {
      score += 10;
    } else {
      return null;
    }
  }

  if (pathSegs.length !== patternSegs.length) return null;
  return { params, pathname: normalizedPath, pattern: rawPattern, score: score + 2 };
}
