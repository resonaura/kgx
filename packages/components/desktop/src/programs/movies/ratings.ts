/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MovieItem } from './types.js';

export interface ExternalRatings {
  readonly rottenTomatoes?: number;
  readonly rottenTomatoesUrl?: string;
  readonly metacritic?: number;
  readonly imdb?: number;
}

export interface WikidataRatingBinding {
  readonly imdb?: { readonly value?: string };
  readonly rtSlug?: { readonly value?: string };
  readonly score?: { readonly value?: string };
  readonly methodLabel?: { readonly value?: string };
}

const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';
const ratingsCache = new Map<string, ExternalRatings>();

function parsePercentScore(raw: string): number | undefined {
  const pctMatch = raw.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch?.[1]) {
    const n = Math.round(Number.parseFloat(pctMatch[1]));
    if (n >= 0 && n <= 100) return n;
  }
  const tenMatch = raw.match(/(\d+(?:\.\d+)?)\s*\/\s*10\b/);
  if (tenMatch?.[1]) {
    const n = Math.round(Number.parseFloat(tenMatch[1]) * 10);
    if (n >= 0 && n <= 100) return n;
  }
  return undefined;
}

function parseMetascore(raw: string): number | undefined {
  const m = raw.match(/(\d+(?:\.\d+)?)\s*(?:\/\s*100)?/);
  if (!m?.[1]) return undefined;
  const n = Math.round(Number.parseFloat(m[1]));
  return n >= 0 && n <= 100 ? n : undefined;
}

function parseImdbOutOfTen(raw: string): number | undefined {
  const m = raw.match(/(\d+(?:\.\d+)?)\s*\/\s*10\b/);
  if (!m?.[1]) return undefined;
  const n = Number.parseFloat(m[1]);
  return Number.isFinite(n) && n > 0 && n <= 10 ? n : undefined;
}

/**
 * Pure parser for Wikidata SPARQL bindings (`P345` IMDb, `P1258` Rotten Tomatoes ID,
 * `P444` review score with `P459` determination method: Tomatometer, Metascore, IMDb weighted avg).
 */
export function parseWikidataRatingsBindings(
  bindings: readonly WikidataRatingBinding[],
): Map<string, ExternalRatings> {
  const acc = new Map<
    string,
    {
      rtTomatometer?: number;
      rtAverage?: number;
      rtUrl?: string;
      metacritic?: number;
      imdb?: number;
    }
  >();

  for (const row of bindings) {
    const imdbId = row.imdb?.value?.trim();
    if (!imdbId || !imdbId.startsWith('tt')) continue;
    const cur = acc.get(imdbId) ?? {};
    const slug = row.rtSlug?.value?.trim();
    if (slug && !cur.rtUrl) {
      cur.rtUrl = `https://www.rottentomatoes.com/${slug.replace(/^\/+/, '')}`;
    }
    const score = row.score?.value?.trim() ?? '';
    const method = (row.methodLabel?.value ?? '').toLowerCase();
    if (score) {
      if (method.includes('tomatometer')) {
        const val = parsePercentScore(score);
        if (val !== undefined) cur.rtTomatometer = val;
      } else if (method.includes('rotten tomatoes') && cur.rtAverage === undefined) {
        const val = parsePercentScore(score);
        if (val !== undefined) cur.rtAverage = val;
      } else if (method.includes('metascore') || method.includes('metacritic')) {
        const val = parseMetascore(score);
        if (val !== undefined) cur.metacritic = val;
      } else if (method.includes('weighted average')) {
        const val = parseImdbOutOfTen(score);
        if (val !== undefined) cur.imdb = val;
      }
    }
    acc.set(imdbId, cur);
  }

  const out = new Map<string, ExternalRatings>();
  for (const [imdbId, v] of acc.entries()) {
    const rottenTomatoes = v.rtTomatometer ?? v.rtAverage;
    if (
      rottenTomatoes !== undefined ||
      v.metacritic !== undefined ||
      v.rtUrl !== undefined ||
      v.imdb !== undefined
    ) {
      out.set(imdbId, {
        ...(rottenTomatoes !== undefined ? { rottenTomatoes } : {}),
        ...(v.rtUrl ? { rottenTomatoesUrl: v.rtUrl } : {}),
        ...(v.metacritic !== undefined ? { metacritic: v.metacritic } : {}),
        ...(v.imdb !== undefined ? { imdb: v.imdb } : {}),
      });
    }
  }
  return out;
}

/**
 * Fetches Rotten Tomatoes (Tomatometer %) and Metacritic (Metascore) ratings in one keyless
 * CORS-enabled Wikidata SPARQL batch request (`VALUES ?imdb { ... }`), cached in memory.
 */
export async function fetchWikidataRatingsBatch(
  imdbIds: readonly string[],
): Promise<ReadonlyMap<string, ExternalRatings>> {
  const cleanIds = [...new Set(imdbIds.filter((id) => /^tt\d+$/.test(id)))];
  const result = new Map<string, ExternalRatings>();
  const missing: string[] = [];

  for (const id of cleanIds) {
    const cached = ratingsCache.get(id);
    if (cached) {
      result.set(id, cached);
    } else {
      missing.push(id);
    }
  }
  if (missing.length === 0 || typeof fetch !== 'function') return result;

  const batch = missing.slice(0, 24);
  const valuesClause = batch.map((id) => `"${id}"`).join(' ');
  const query =
    `SELECT ?imdb ?rtSlug ?score ?methodLabel WHERE { ` +
    `VALUES ?imdb { ${valuesClause} } ` +
    `?item wdt:P345 ?imdb . ` +
    `OPTIONAL { ?item wdt:P1258 ?rtSlug . } ` +
    `OPTIONAL { ?item p:P444 ?stmt . ?stmt ps:P444 ?score . ` +
    `OPTIONAL { ?stmt pq:P459 ?method . ?method rdfs:label ?methodLabel . FILTER(LANG(?methodLabel) = "en") } } }`;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), 6000) : undefined;
  try {
    const url = `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/sparql-results+json' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return result;
    const json = (await res.json()) as {
      readonly results?: { readonly bindings?: readonly WikidataRatingBinding[] };
    };
    const parsed = parseWikidataRatingsBindings(json.results?.bindings ?? []);
    for (const id of batch) {
      const entry = parsed.get(id) ?? {};
      ratingsCache.set(id, entry);
      if (Object.keys(entry).length > 0) result.set(id, entry);
    }
  } catch {
    // Graceful degradation when Wikidata is slow or offline
  } finally {
    if (timer) clearTimeout(timer);
  }
  return result;
}

export function mergeExternalRatings(item: MovieItem, ratings?: ExternalRatings): MovieItem {
  if (!ratings) return item;
  return {
    ...item,
    rating: item.rating ?? ratings.imdb,
    rottenTomatoes: item.rottenTomatoes ?? ratings.rottenTomatoes,
    rottenTomatoesUrl: item.rottenTomatoesUrl ?? ratings.rottenTomatoesUrl,
    metacritic: item.metacritic ?? ratings.metacritic,
  };
}

const posterProbeCache = new Map<string, Promise<boolean>>();
const fallbackPosterCache = new Map<string, Promise<string | undefined>>();

export function extractWikipediaPageImage(json: unknown): string | undefined {
  if (!json || typeof json !== 'object') return undefined;
  const pages = (json as { readonly query?: { readonly pages?: Record<string, unknown> } }).query
    ?.pages;
  if (!pages || typeof pages !== 'object') return undefined;
  for (const page of Object.values(pages)) {
    if (!page || typeof page !== 'object') continue;
    const src = (page as { readonly thumbnail?: { readonly source?: unknown } }).thumbnail?.source;
    if (typeof src === 'string' && src.startsWith('http')) {
      return src.split('?')[0];
    }
  }
  return undefined;
}

/** Checks via CORS HEAD whether a poster URL exists (cached across all cards). */
export function probePosterUrl(url: string): Promise<boolean> {
  if (!url.startsWith('http') || typeof fetch !== 'function') return Promise.resolve(false);
  const existing = posterProbeCache.get(url);
  if (existing) return existing;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/happy-dom|jsdom/i.test(ua)) return Promise.resolve(true);

  const req = (async () => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const timer = controller ? setTimeout(() => controller.abort(), 3500) : undefined;
    try {
      const res = await fetch(url, {
        method: 'HEAD',
        ...(controller ? { signal: controller.signal } : {}),
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  })();
  posterProbeCache.set(url, req);
  return req;
}

/**
 * Resolves a CORS-enabled fallback poster when Metahub returns 404:
 * 1. Wikipedia `pageimages` API (`origin=*` → `upload.wikimedia.org`, CORS `*`).
 * 2. Apple iTunes Search API (`feature-movie`, year ±1 → `is1-ssl.mzstatic.com`, CORS `*`).
 */
export function resolveFallbackPoster(title: string, year?: number): Promise<string | undefined> {
  const cleanTitle = title.trim();
  if (!cleanTitle || typeof fetch !== 'function') return Promise.resolve(undefined);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/happy-dom|jsdom/i.test(ua)) return Promise.resolve(undefined);

  const cacheKey = `${cleanTitle.toLowerCase()}:${year ?? ''}`;
  const existing = fallbackPosterCache.get(cacheKey);
  if (existing) return existing;

  const req = (async (): Promise<string | undefined> => {
    // 1. Batched Wikipedia pageimages lookup (`Title`, `Title (film)`, `Title (YYYY film)`)
    const candidates = [
      cleanTitle,
      `${cleanTitle} (film)`,
      ...(year ? [`${cleanTitle} (${year} film)`] : []),
    ];
    try {
      const url =
        `https://en.wikipedia.org/w/api.php?action=query&prop=pageimages&pithumbsize=600&redirects=1` +
        `&format=json&origin=*&titles=${encodeURIComponent(candidates.join('|'))}`;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
      const timer = controller ? setTimeout(() => controller.abort(), 4000) : undefined;
      try {
        const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
        if (res.ok) {
          const thumb = extractWikipediaPageImage(await res.json());
          if (thumb) return thumb;
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // Fall through to iTunes Search
    }

    // 2. Apple iTunes Search API fallback (`600x900bb.jpg`, CORS `*`)
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTitle)}&country=us&limit=6`;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
      const timer = controller ? setTimeout(() => controller.abort(), 4000) : undefined;
      try {
        const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
        if (res.ok) {
          const data = (await res.json()) as {
            readonly results?: readonly {
              readonly kind?: string;
              readonly trackName?: string;
              readonly releaseDate?: string;
              readonly artworkUrl100?: string;
            }[];
          };
          const norm = cleanTitle
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();
          const match = (data.results ?? []).find((r) => {
            if (r.kind !== 'feature-movie' || !r.artworkUrl100) return false;
            const rName = (r.trackName ?? '')
              .replace(/\s*\(\d{4}\)\s*$/, '')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, ' ')
              .trim();
            if (rName !== norm && !rName.includes(norm)) return false;
            if (year) {
              const ry = Number.parseInt((r.releaseDate ?? '').slice(0, 4), 10);
              if (!Number.isFinite(ry) || Math.abs(ry - year) > 1) return false;
            }
            return true;
          });
          if (match?.artworkUrl100) {
            return match.artworkUrl100.replace(/\/\d+x\d+bb\.(?:png|jpg|jpeg)$/i, '/600x900bb.jpg');
          }
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch {
      // No fallback available
    }

    return undefined;
  })();

  fallbackPosterCache.set(cacheKey, req);
  return req;
}

const topToneCache = new Map<string, Promise<'light' | 'dark'>>();
const TOP_TONE_THRESHOLD = 140;

/** Matches desktop wallpaper `topTone` threshold (`> 140` => light surface, dark ink). */
export function topToneFromLuminance(luminance: number): 'light' | 'dark' {
  return luminance > TOP_TONE_THRESHOLD ? 'light' : 'dark';
}

/** Matches the horizontal readability scrim composited over `HeroBanner` in `home.tsx`. */
function heroScrimAlphaAt(t: number): number {
  if (t <= 0.48) return 0.88 + (0.44 - 0.88) * (Math.max(0, t) / 0.48);
  return 0.44 + (0.08 - 0.44) * ((Math.min(1, t) - 0.48) / 0.52);
}

/**
 * Computes average relative luminance (`0..255`, Rec. 709) across the upper backdrop band behind
 * the floating header controls. Pass `{ heroScrim: true }` when sampling the Cinema hero so the
 * horizontal dark readability scrim is composited before thresholding.
 */
export function computeTopLuminance(
  rgbaBytes: ArrayLike<number>,
  width: number,
  height: number,
  topFraction = 0.14,
  options?: {
    readonly heroScrim?: boolean;
    readonly xStart?: number;
    readonly xEnd?: number;
  },
): number {
  if (width <= 0 || height <= 0) return 0;
  const topRows = Math.max(1, Math.floor(height * topFraction));
  const xStart = Math.max(0, Math.floor(width * (options?.xStart ?? 0.2)));
  const xEnd = Math.min(width, Math.max(xStart + 1, Math.ceil(width * (options?.xEnd ?? 0.95))));
  const useScrim = Boolean(options?.heroScrim);
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (let y = 0; y < topRows; y += 1) {
    for (let x = xStart; x < xEnd; x += 1) {
      const i = (y * width + x) * 4;
      let r = rgbaBytes[i] ?? 0;
      let g = rgbaBytes[i + 1] ?? 0;
      let b = rgbaBytes[i + 2] ?? 0;
      if (useScrim) {
        const a = heroScrimAlphaAt(width > 1 ? x / (width - 1) : 0.5);
        r = r * (1 - a) + 7 * a;
        g = g * (1 - a) + 7 * a;
        b = b * (1 - a) + 10 * a;
      }
      rSum += r;
      gSum += g;
      bSum += b;
      count += 1;
    }
  }
  if (count === 0) return 0;
  return Math.round(0.2126 * (rSum / count) + 0.7152 * (gSum / count) + 0.0722 * (bSum / count));
}

/**
 * Samples the top edge of a hero backdrop via `fetch` (CORS-proxy friendly in WASM) + offscreen
 * canvas to choose `'light'` or `'dark'` for the floating header's `KgxUiThemeScope`.
 */
export function sampleTopBackdropTone(url?: string): Promise<'light' | 'dark'> {
  if (!url || !url.startsWith('http') || typeof fetch !== 'function') {
    return Promise.resolve('dark');
  }
  const existing = topToneCache.get(url);
  if (existing) return existing;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (typeof document === 'undefined' || /happy-dom|jsdom/i.test(ua)) {
    return Promise.resolve('dark');
  }

  const req = (async (): Promise<'light' | 'dark'> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const timer = controller ? setTimeout(() => controller.abort(), 5000) : undefined;
    let bitmap: ImageBitmap | undefined;
    try {
      const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
      if (!res.ok) return 'dark';
      const blob = await res.blob();
      if (typeof createImageBitmap !== 'function') return 'dark';
      bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      const w = 64;
      const h = 36;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return 'dark';
      ctx.drawImage(bitmap, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      return topToneFromLuminance(
        computeTopLuminance(data, w, h, 0.14, { heroScrim: true, xStart: 0.3, xEnd: 0.7 }),
      );
    } catch {
      return 'dark';
    } finally {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();
      if (timer) clearTimeout(timer);
    }
  })();

  topToneCache.set(url, req);
  return req;
}
