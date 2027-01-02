/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { browserLocation, resolveCityName } from '../weather/live/location.js';
import { searchCinemetaCatalog } from './cinemeta.js';
import type { CinemaRegionInfo, MovieItem } from './types.js';

interface RegionDefinition {
  readonly code: string;
  readonly country: string;
  readonly primaryChain: string;
  readonly chains: readonly string[];
  readonly itunesStorefront?: string;
  readonly showtimesBaseUrl: string;
  readonly isGlobalFallback?: boolean;
}

const REGION_TABLE: Readonly<Record<string, RegionDefinition>> = {
  CA: {
    code: 'CA',
    country: 'Canada',
    primaryChain: 'Cineplex',
    chains: ['Cineplex', 'Landmark Cinemas'],
    itunesStorefront: 'ca',
    showtimesBaseUrl: 'https://www.cineplex.com/search?q=',
  },
  US: {
    code: 'US',
    country: 'United States',
    primaryChain: 'AMC Theatres',
    chains: ['AMC Theatres', 'Regal', 'Fandango'],
    itunesStorefront: 'us',
    showtimesBaseUrl: 'https://www.amctheatres.com/search?q=',
  },
  UA: {
    code: 'UA',
    country: 'Ukraine',
    primaryChain: 'Multiplex',
    chains: ['Multiplex', 'Planeta Kino'],
    itunesStorefront: 'ua',
    showtimesBaseUrl: 'https://multiplex.ua/search?q=',
  },
  DE: {
    code: 'DE',
    country: 'Germany',
    primaryChain: 'Kinowelt',
    chains: ['Kinowelt', 'UCI Cinemas', 'CinemaxX'],
    itunesStorefront: 'de',
    showtimesBaseUrl: 'https://www.uci-kinowelt.de/suche?q=',
  },
  AT: {
    code: 'AT',
    country: 'Austria',
    primaryChain: 'Cineplexx',
    chains: ['Cineplexx', 'Kinowelt'],
    itunesStorefront: 'at',
    showtimesBaseUrl: 'https://www.cineplexx.at/search?q=',
  },
  CH: {
    code: 'CH',
    country: 'Switzerland',
    primaryChain: 'Pathé',
    chains: ['Pathé', 'Arena Cinemas'],
    itunesStorefront: 'ch',
    showtimesBaseUrl: 'https://pathe.ch/en/search?q=',
  },
  GB: {
    code: 'GB',
    country: 'United Kingdom',
    primaryChain: 'ODEON',
    chains: ['ODEON', 'Vue', 'Cineworld'],
    itunesStorefront: 'gb',
    showtimesBaseUrl: 'https://www.odeon.co.uk/search/?q=',
  },
  FR: {
    code: 'FR',
    country: 'France',
    primaryChain: 'Pathé',
    chains: ['Pathé', 'UGC', 'MK2'],
    itunesStorefront: 'fr',
    showtimesBaseUrl: 'https://www.pathe.fr/search?q=',
  },
  PL: {
    code: 'PL',
    country: 'Poland',
    primaryChain: 'Cinema City',
    chains: ['Cinema City', 'Helios', 'Multikino'],
    itunesStorefront: 'pl',
    showtimesBaseUrl: 'https://www.cinema-city.pl/search?q=',
  },
  ES: {
    code: 'ES',
    country: 'Spain',
    primaryChain: 'Cinesa',
    chains: ['Cinesa', 'Cine Yelmo'],
    itunesStorefront: 'es',
    showtimesBaseUrl: 'https://www.cinesa.es/search?q=',
  },
  IT: {
    code: 'IT',
    country: 'Italy',
    primaryChain: 'UCI Cinemas',
    chains: ['UCI Cinemas', 'The Space'],
    itunesStorefront: 'it',
    showtimesBaseUrl: 'https://www.ucicinemas.it/search?q=',
  },
  NL: {
    code: 'NL',
    country: 'Netherlands',
    primaryChain: 'Pathé',
    chains: ['Pathé', 'Vue'],
    itunesStorefront: 'nl',
    showtimesBaseUrl: 'https://www.pathe.nl/zoeken?q=',
  },
  JP: {
    code: 'JP',
    country: 'Japan',
    primaryChain: 'TOHO Cinemas',
    chains: ['TOHO Cinemas', 'Aeon Cinema'],
    itunesStorefront: 'jp',
    showtimesBaseUrl: 'https://hlo.tohotheater.jp/net/movie/search.do?q=',
  },
  AU: {
    code: 'AU',
    country: 'Australia',
    primaryChain: 'HOYTS',
    chains: ['HOYTS', 'Event Cinemas'],
    itunesStorefront: 'au',
    showtimesBaseUrl: 'https://www.hoyts.com.au/search?q=',
  },
  GLOBAL: {
    code: 'GLOBAL',
    country: 'Worldwide',
    primaryChain: 'Global Box Office',
    chains: ['IMDb Cinema', 'Global Box Office'],
    showtimesBaseUrl: 'https://www.imdb.com/find/?q=',
    isGlobalFallback: true,
  },
};

export const SELECTABLE_CINEMA_REGIONS: readonly CinemaRegionInfo[] =
  'CA,US,UA,DE,GB,FR,PL,ES,IT,JP,AU,GLOBAL'.split(',').map((code) => resolveCinemaRegion(code));

const TZ_TO_COUNTRY: Readonly<Record<string, string>> = Object.fromEntries(
  (
    'CA:America/Vancouver,America/Toronto,America/Edmonton,America/Winnipeg,America/Halifax,America/St_Johns,America/Montreal;' +
    'US:America/New_York,America/Chicago,America/Denver,America/Los_Angeles,America/Phoenix,America/Anchorage,Pacific/Honolulu;' +
    'UA:Europe/Kyiv,Europe/Kiev;DE:Europe/Berlin;AT:Europe/Vienna;CH:Europe/Zurich;' +
    'GB:Europe/London;FR:Europe/Paris;PL:Europe/Warsaw;ES:Europe/Madrid;IT:Europe/Rome;' +
    'NL:Europe/Amsterdam;JP:Asia/Tokyo;AU:Australia/Sydney,Australia/Melbourne'
  )
    .split(';')
    .flatMap((group) => {
      const [cc, zones] = group.split(':');
      return zones!.split(',').map((z) => [z, cc!]);
    }),
);

export function resolveCinemaRegion(code?: string, city?: string): CinemaRegionInfo {
  const norm = (code ?? '').trim().toUpperCase();
  const def = REGION_TABLE[norm] ?? REGION_TABLE.GLOBAL!;
  return {
    code: def.code,
    country: def.country,
    ...(city?.trim() ? { city: city.trim() } : {}),
    primaryChain: def.primaryChain,
    chains: def.chains,
    itunesStorefront: def.itunesStorefront,
    showtimesBaseUrl: def.showtimesBaseUrl,
    isGlobalFallback: Boolean(def.isGlobalFallback),
  };
}

export function inferRegionFromLocale(): CinemaRegionInfo {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TZ_TO_COUNTRY[tz]) {
      return resolveCinemaRegion(TZ_TO_COUNTRY[tz]);
    }
  } catch {
    // Ignore Intl errors in constrained runtimes
  }
  if (typeof navigator !== 'undefined' && navigator.language) {
    const parts = navigator.language.split(/[-_]/);
    const regionTag = parts[1]?.toUpperCase();
    if (regionTag && REGION_TABLE[regionTag]) {
      return resolveCinemaRegion(regionTag);
    }
  }
  return resolveCinemaRegion('GLOBAL');
}

/**
 * Detects the user's cinema region using the same non-intrusive pipeline as Weather/Locator:
 * 1. Already-granted browser Geolocation + OSM Nominatim/Photon reverse geocoding.
 * 2. Keyless CORS IP geolocation (`get.geojs.io/v1/ip/geo.json`).
 * 3. Instant timezone / browser locale inference, falling back cleanly to `GLOBAL`.
 */
export async function detectCinemaRegion(options?: {
  readonly live?: boolean;
}): Promise<CinemaRegionInfo> {
  if (options?.live === false || typeof fetch !== 'function') {
    return inferRegionFromLocale();
  }
  try {
    const fix = await browserLocation(false);
    if (fix) {
      const place = await resolveCityName(fix.lat, fix.lon);
      if (place?.countryCode) {
        return resolveCinemaRegion(place.countryCode, place.name);
      }
    }
  } catch {
    // Fall through to CORS IP geo
  }

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const timer = controller ? setTimeout(() => controller.abort(), 3500) : undefined;
    try {
      const res = await fetch(
        'https://get.geojs.io/v1/ip/geo.json',
        controller ? { signal: controller.signal } : undefined,
      );
      if (res.ok) {
        const geo = (await res.json()) as {
          readonly country_code?: string;
          readonly city?: string;
        };
        if (geo.country_code) {
          return resolveCinemaRegion(geo.country_code, geo.city);
        }
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    // Fall through to timezone/locale inference
  }

  return inferRegionFromLocale();
}

export function upgradeItunesArtwork(raw?: string): string | undefined {
  if (!raw || !raw.startsWith('http')) return undefined;
  return raw.replace(/\/\d+x\d+bb\.(?:png|jpg|jpeg)$/i, '/600x900bb.jpg');
}

function cleanItunesTitle(raw: string): { readonly title: string; readonly yearHint?: number } {
  const m = raw.match(/^(.*?)\s*\(((?:19|20)\d{2})\)\s*$/);
  if (m?.[1] && m[2]) {
    return { title: m[1].trim(), yearHint: Number.parseInt(m[2], 10) };
  }
  return { title: raw.trim() };
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, ' ')
    .trim();
}

interface RawItunesEntry {
  readonly id?: { readonly attributes?: { readonly 'im:id'?: string } };
  readonly 'im:name'?: { readonly label?: string };
  readonly 'im:releaseDate'?: { readonly label?: string };
  readonly 'im:image'?: readonly { readonly label?: string }[];
  readonly 'im:artist'?: { readonly label?: string };
  readonly category?: { readonly attributes?: { readonly label?: string } };
  readonly summary?: { readonly label?: string };
  readonly link?:
    | {
        readonly attributes?: {
          readonly rel?: string;
          readonly href?: string;
          readonly type?: string;
        };
      }
    | readonly {
        readonly attributes?: {
          readonly rel?: string;
          readonly href?: string;
          readonly type?: string;
        };
      }[];
}

function parseItunesEntry(entry: RawItunesEntry, region: CinemaRegionInfo): MovieItem | null {
  const rawName = entry['im:name']?.label?.trim();
  if (!rawName) return null;
  const { title, yearHint } = cleanItunesTitle(rawName);
  const rel = entry['im:releaseDate']?.label ?? '';
  const isoMatch = rel.match(/^((?:19|20)\d{2}-\d{2}-\d{2})/);
  const releaseDate = isoMatch?.[1];
  const yearMatch = rel.match(/\b((?:19|20)\d{2})\b/);
  const year = yearHint ?? (yearMatch?.[1] ? Number.parseInt(yearMatch[1], 10) : 2026);
  const imgs = entry['im:image'] ?? [];
  const rawArt = imgs[imgs.length - 1]?.label ?? imgs[0]?.label;
  const poster = upgradeItunesArtwork(rawArt);
  const links = Array.isArray(entry.link) ? entry.link : entry.link ? [entry.link] : [];
  const previewVideoUrl = links.find(
    (l) => l.attributes?.rel === 'enclosure' && l.attributes?.href?.startsWith('http'),
  )?.attributes?.href;
  const genre = entry.category?.attributes?.label?.trim();
  const director = entry['im:artist']?.label?.trim();
  const itunesId = entry.id?.attributes?.['im:id'] ?? normalizeTitleKey(title).replace(/\s+/g, '-');

  return {
    imdbId: `itunes:${region.code.toLowerCase()}:${itunesId}`,
    kind: 'movie',
    title,
    year,
    ...(releaseDate ? { releaseDate } : {}),
    genres: genre ? [genre] : ['Cinema'],
    directors: director ? [director] : [],
    cast: [],
    language: region.code.toLowerCase(),
    synopsis: entry.summary?.label?.trim() ?? '',
    poster,
    backdrop: poster,
    previewVideoUrl,
    theaterChain: region.primaryChain,
    showtimesUrl: `${region.showtimesBaseUrl}${encodeURIComponent(title)}`,
    availableProviders: [],
  };
}

function titlesMatch(a: string, b: string): boolean {
  const ka = normalizeTitleKey(a);
  const kb = normalizeTitleKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  if (ka.length >= 6 && kb.length >= 6 && (ka.includes(kb) || kb.includes(ka))) return true;
  const ta = new Set(ka.split(' ').filter((w) => w.length > 2));
  const tb = new Set(kb.split(' ').filter((w) => w.length > 2));
  if (ta.size === 0 || tb.size === 0) return false;
  let overlap = 0;
  for (const w of ta) if (tb.has(w)) overlap += 1;
  return overlap / Math.max(ta.size, tb.size) >= 0.75;
}

/**
 * Fetches the live regional cinema chart for `region` from the Apple storefront RSS feed
 * (keyless + CORS `*`), then cross-matches the top entries against Cinemeta/IMDb to attach
 * canonical IMDb IDs, official backdrops, logos, ratings, and YouTube trailers.
 */
export async function fetchRegionalTheatricalChart(
  region: CinemaRegionInfo,
  limit = 16,
): Promise<readonly MovieItem[]> {
  if (!region.itunesStorefront || typeof fetch !== 'function') return [];
  const url = `https://itunes.apple.com/${region.itunesStorefront}/rss/topmovies/limit=${Math.min(25, limit + 4)}/json`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), 5500) : undefined;
  let parsed: MovieItem[] = [];
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      readonly feed?: { readonly entry?: readonly RawItunesEntry[] | RawItunesEntry };
    };
    const rawEntries = data.feed?.entry;
    const entries = Array.isArray(rawEntries) ? rawEntries : rawEntries ? [rawEntries] : [];
    parsed = entries
      .map((e) => parseItunesEntry(e, region))
      .filter((x): x is MovieItem => x !== null)
      .slice(0, limit);
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }

  // Enrich top 8 regional cinema releases with canonical IMDb IDs, backdrops & trailers in parallel
  const enrichLimit = Math.min(8, parsed.length);
  const enrichedTop = await Promise.all(
    parsed.slice(0, enrichLimit).map(async (item) => {
      try {
        const hits = await searchCinemetaCatalog(item.title);
        const key = normalizeTitleKey(item.title);
        const exact =
          hits.find(
            (h) =>
              h.kind === 'movie' &&
              normalizeTitleKey(h.title) === key &&
              Math.abs(h.year - item.year) <= 2,
          ) ??
          hits.find(
            (h) =>
              h.kind === 'movie' &&
              titlesMatch(h.title, item.title) &&
              Math.abs(h.year - item.year) <= 2,
          ) ??
          hits.find((h) => h.kind === 'movie' && normalizeTitleKey(h.title) === key);
        if (!exact) return item;
        return {
          ...exact,
          localizedTitle:
            normalizeTitleKey(item.title) !== normalizeTitleKey(exact.title)
              ? item.title
              : exact.localizedTitle,
          poster: exact.poster ?? item.poster,
          backdrop: exact.backdrop ?? item.backdrop,
          releaseDate: item.releaseDate ?? exact.releaseDate,
          synopsis: exact.synopsis || item.synopsis,
          previewVideoUrl: item.previewVideoUrl,
          theaterChain: region.primaryChain,
          showtimesUrl: `${region.showtimesBaseUrl}${encodeURIComponent(exact.title)}`,
        };
      } catch {
        return item;
      }
    }),
  );

  const seen = new Set<string>();
  const out: MovieItem[] = [];
  for (const item of [...enrichedTop, ...parsed.slice(enrichLimit)]) {
    if (seen.has(item.imdbId)) continue;
    seen.add(item.imdbId);
    out.push(item);
  }
  return out;
}

const previewCache = new Map<string, string | null>();

/**
 * Fetches a direct CORS-enabled H.264 `.m4v` trailer preview from the keyless iTunes Search API
 * so trailers also play directly inside the WASM/GPU `KgxVideo` pipeline.
 */
export async function fetchItunesPreviewUrl(
  title: string,
  countryCode = 'us',
  yearHint?: number,
): Promise<string | undefined> {
  if (typeof fetch !== 'function' || !title.trim()) return undefined;
  const cc = countryCode === 'GLOBAL' ? 'us' : countryCode.toLowerCase();
  const key = normalizeTitleKey(title);
  const cacheKey = `${cc}:${key}:${yearHint ?? ''}`;
  if (previewCache.has(cacheKey)) return previewCache.get(cacheKey) ?? undefined;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), 4500) : undefined;
  try {
    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(title)}&country=${encodeURIComponent(cc)}&limit=8`,
      controller ? { signal: controller.signal } : undefined,
    );
    if (!res.ok) {
      previewCache.set(cacheKey, null);
      return undefined;
    }
    const json = (await res.json()) as {
      readonly results?: readonly {
        readonly kind?: string;
        readonly trackName?: string;
        readonly releaseDate?: string;
        readonly previewUrl?: string;
      }[];
    };
    const candidates = (json.results ?? []).filter(
      (r) =>
        r.kind === 'feature-movie' &&
        typeof r.previewUrl === 'string' &&
        r.previewUrl.startsWith('http') &&
        r.trackName &&
        titlesMatch(cleanItunesTitle(r.trackName).title, title),
    );
    const match =
      yearHint !== undefined
        ? candidates.find((r) => {
            const ry = Number.parseInt((r.releaseDate ?? '').slice(0, 4), 10);
            return Number.isFinite(ry) && Math.abs(ry - yearHint) <= 1;
          })
        : candidates[0];
    const url = match?.previewUrl ?? null;
    previewCache.set(cacheKey, url);
    return url ?? undefined;
  } catch {
    return undefined;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
