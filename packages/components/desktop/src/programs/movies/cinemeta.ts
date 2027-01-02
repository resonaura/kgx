/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MovieEpisode, MovieItem, MovieKind, MovieSeason, MovieTrailer } from './types.js';

const CINEMETA_BASE = 'https://v3-cinemeta.strem.io';

const METAHUB_CORS_BASE = 'https://live.metahub.space';

export function normalizeMetahubUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || !raw.startsWith('http')) return undefined;
  return raw
    .replace('https://images.metahub.space/', `${METAHUB_CORS_BASE}/`)
    .replace('http://images.metahub.space/', `${METAHUB_CORS_BASE}/`)
    .replace('/poster/small/', '/poster/medium/')
    .replace('/background/small/', '/background/large/')
    .replace('/background/medium/', '/background/large/')
    .replace('/logo/small/', '/logo/medium/');
}

export function metahubPoster(imdbId: string): string {
  return `${METAHUB_CORS_BASE}/poster/medium/${imdbId}/img`;
}

export function metahubBackdrop(imdbId: string): string {
  return `${METAHUB_CORS_BASE}/background/large/${imdbId}/img`;
}

export function metahubLogo(imdbId: string): string {
  return `${METAHUB_CORS_BASE}/logo/medium/${imdbId}/img`;
}

export function youtubeTrailerOf(
  youtubeId: string,
  title = 'Official Trailer',
  type = 'Trailer',
): MovieTrailer {
  return {
    id: `yt-${youtubeId}`,
    title,
    type,
    youtubeId,
    url: `https://www.youtube.com/watch?v=${youtubeId}`,
    thumbnail: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
  };
}

export function trailersOfItem(item: MovieItem): readonly MovieTrailer[] {
  if (item.trailers && item.trailers.length > 0) return item.trailers;
  if (!item.trailerUrl) return [];
  const m = item.trailerUrl.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m?.[1] ? [youtubeTrailerOf(m[1], `${item.title} — Official Trailer`)] : [];
}

export function buildTrailersForItem(item: MovieItem): readonly MovieTrailer[] {
  const list = trailersOfItem(item).map((t, idx) =>
    idx === 0 && item.previewVideoUrl && !t.previewUrl
      ? { ...t, previewUrl: item.previewVideoUrl }
      : t,
  );
  if (list.length > 0) return list;
  if (item.previewVideoUrl) {
    return [
      {
        id: `preview-${item.imdbId}`,
        title: `${item.title} — Official Preview`,
        type: 'Trailer',
        url: item.previewVideoUrl,
        previewUrl: item.previewVideoUrl,
        thumbnail: item.backdrop ?? item.poster ?? '',
      },
    ];
  }
  return [];
}

function upgradePoster(raw: unknown, imdbId: string): string {
  return normalizeMetahubUrl(raw) ?? metahubPoster(imdbId);
}

function strList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === 'string' && x.length > 0);
}

function parseIsoReleaseDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const m = raw.trim().match(/^((?:19|20)\d{2})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

function parseYear(raw: Record<string, unknown>): number {
  const rel = raw.releaseInfo ?? raw.year ?? raw.released;
  if (typeof rel === 'number' && Number.isFinite(rel)) return rel;
  if (typeof rel === 'string') {
    const m = rel.match(/\b(19|20)\d{2}\b/);
    if (m) return Number.parseInt(m[0], 10);
  }
  return 2026;
}

function parseRuntime(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw === 'string') {
    const m = raw.match(/\d+/);
    if (m) return Number.parseInt(m[0], 10);
  }
  return undefined;
}

function parseRating(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const n = Number.parseFloat(raw);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function parseTrailers(raw: Record<string, unknown>, title: string): readonly MovieTrailer[] {
  const seen = new Set<string>();
  const out: MovieTrailer[] = [];
  const push = (ytId: string, label: string, type: string) => {
    const clean = ytId.trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push(youtubeTrailerOf(clean, label, type));
  };

  if (Array.isArray(raw.trailerStreams)) {
    for (let i = 0; i < raw.trailerStreams.length; i += 1) {
      const entry = raw.trailerStreams[i];
      if (!entry || typeof entry !== 'object') continue;
      const t = entry as Record<string, unknown>;
      if (typeof t.ytId === 'string') {
        const label =
          typeof t.title === 'string' && t.title.trim()
            ? t.title.trim()
            : i === 0
              ? `${title} — Official Trailer`
              : `${title} — Trailer ${i + 1}`;
        push(t.ytId, label, 'Trailer');
      }
    }
  }
  if (Array.isArray(raw.trailers)) {
    for (let i = 0; i < raw.trailers.length; i += 1) {
      const entry = raw.trailers[i];
      if (!entry || typeof entry !== 'object') continue;
      const t = entry as Record<string, unknown>;
      if (typeof t.source === 'string') {
        const type = typeof t.type === 'string' && t.type ? t.type : 'Trailer';
        const label =
          out.length === 0 ? `${title} — Official ${type}` : `${title} — ${type} ${out.length + 1}`;
        push(t.source, label, type);
      }
    }
  }
  return out;
}

function parseSeasons(
  rawVideos: unknown,
  imdbId: string,
  fallbackRuntime?: number,
): readonly MovieSeason[] {
  if (!Array.isArray(rawVideos)) return [];
  const bySeason = new Map<number, MovieEpisode[]>();
  for (const entry of rawVideos) {
    if (!entry || typeof entry !== 'object') continue;
    const v = entry as Record<string, unknown>;
    const season = Number(v.season ?? 0);
    const episode = Number(v.episode ?? v.number ?? 0);
    if (!Number.isFinite(season) || !Number.isFinite(episode) || season <= 0 || episode <= 0) {
      continue;
    }
    const rawReleased =
      typeof v.released === 'string'
        ? v.released
        : typeof v.firstAired === 'string'
          ? v.firstAired
          : undefined;
    const releasedMs = rawReleased ? Date.parse(rawReleased) : Number.NaN;
    const todayEndMs = Date.parse(`${new Date().toISOString().slice(0, 10)}T23:59:59Z`);
    const isUnreleased = Number.isFinite(releasedMs) && releasedMs > todayEndMs;
    const list = bySeason.get(season) ?? [];
    list.push({
      id: typeof v.id === 'string' ? v.id : `${imdbId}:${season}:${episode}`,
      season,
      episode,
      title: String(v.name ?? v.title ?? `Episode ${episode}`),
      overview: typeof v.overview === 'string' ? v.overview : undefined,
      thumbnail: isUnreleased ? undefined : normalizeMetahubUrl(v.thumbnail),
      released: rawReleased,
      runtimeMin: fallbackRuntime,
    });
    bySeason.set(season, list);
  }
  return [...bySeason.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, episodes]) => ({
      season,
      title: `Season ${season}`,
      episodes: episodes.sort((a, b) => a.episode - b.episode),
    }));
}

export function parseCinemetaMeta(
  raw: Record<string, unknown>,
  fallbackKind: MovieKind,
): MovieItem | null {
  const imdbId = String(raw.imdb_id ?? raw.id ?? '').trim();
  if (!imdbId.startsWith('tt')) return null;
  const kind: MovieKind =
    raw.type === 'series' || raw.type === 'tv'
      ? 'series'
      : raw.type === 'movie'
        ? 'movie'
        : fallbackKind;
  const title = String(raw.name ?? imdbId);
  const releaseDate = parseIsoReleaseDate(raw.released);
  const rawTmdb = typeof raw.moviedb_id === 'number' ? raw.moviedb_id : Number(raw.moviedb_id);
  const tmdbId = Number.isSafeInteger(rawTmdb) && rawTmdb > 0 ? rawTmdb : undefined;
  const runtimeMin = parseRuntime(raw.runtime);
  const seasons = parseSeasons(raw.videos, imdbId, runtimeMin);
  const trailers = parseTrailers(raw, title);

  return {
    imdbId,
    ...(tmdbId ? { tmdbId } : {}),
    kind,
    title,
    year: parseYear(raw),
    ...(releaseDate ? { releaseDate } : {}),
    runtimeMin,
    rating: parseRating(raw.imdbRating),
    genres: strList(raw.genres ?? raw.genre),
    directors: strList(raw.director),
    cast: strList(raw.cast),
    language: 'en',
    synopsis: typeof raw.description === 'string' ? raw.description : '',
    poster: upgradePoster(raw.poster, imdbId),
    backdrop: normalizeMetahubUrl(raw.background) ?? metahubBackdrop(imdbId),
    logo: normalizeMetahubUrl(raw.logo) ?? metahubLogo(imdbId),
    trailerUrl: trailers[0]?.url,
    ...(trailers.length > 0 ? { trailers } : {}),
    availableProviders: [],
    ...(seasons.length > 0 ? { seasons } : {}),
  };
}

async function fetchJson(url: string, timeoutMs = 6500): Promise<Record<string, unknown> | null> {
  if (typeof fetch !== 'function') return null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Fetches live keyless Cinemeta/IMDb trending catalog with posters, backdrops, logos & trailers. */
export async function fetchCinemetaCatalog(
  kind: MovieKind,
  genre?: string,
  limit = 28,
): Promise<readonly MovieItem[]> {
  const path =
    genre && genre !== 'All'
      ? `/catalog/${kind}/top/genre=${encodeURIComponent(genre)}.json`
      : `/catalog/${kind}/top.json`;
  const data = await fetchJson(`${CINEMETA_BASE}${path}`);
  const metas = Array.isArray(data?.metas) ? data.metas : [];
  const out: MovieItem[] = [];
  for (const raw of metas) {
    if (!raw || typeof raw !== 'object') continue;
    const parsed = parseCinemetaMeta(raw as Record<string, unknown>, kind);
    if (parsed) out.push(parsed);
    if (out.length >= limit) break;
  }
  return out;
}

/** Fetches live keyless Cinemeta recent theatrical releases (current + prior year in Q1). */
export async function fetchCinemetaNewReleases(
  year?: number,
  limit = 32,
): Promise<readonly MovieItem[]> {
  const now = new Date();
  const baseYear = year ?? now.getUTCFullYear();
  const years =
    year !== undefined
      ? [baseYear]
      : now.getUTCMonth() <= 2
        ? [baseYear, baseYear - 1]
        : [baseYear];
  const batches = await Promise.all(
    years.map((y) => fetchJson(`${CINEMETA_BASE}/catalog/movie/year/genre=${y}.json`)),
  );
  const seen = new Set<string>();
  const parsed: MovieItem[] = [];
  for (const data of batches) {
    const metas = Array.isArray(data?.metas) ? data.metas : [];
    for (const raw of metas) {
      if (!raw || typeof raw !== 'object') continue;
      const item = parseCinemetaMeta(raw as Record<string, unknown>, 'movie');
      if (item && !seen.has(item.imdbId)) {
        seen.add(item.imdbId);
        parsed.push(item);
      }
    }
  }
  parsed.sort((a, b) => {
    const dateCmp = (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '');
    if (dateCmp !== 0) return dateCmp;
    return (b.rating ?? 0) - (a.rating ?? 0);
  });
  return parsed.slice(0, limit);
}

/** Sorts titles with highest rating first (rated before unrated, then newest year). */
export function sortByRatingDesc(items: readonly MovieItem[]): MovieItem[] {
  return [...items].sort((a, b) => {
    const ra = a.rating && a.rating > 0 ? a.rating : -1;
    const rb = b.rating && b.rating > 0 ? b.rating : -1;
    if (rb !== ra) return rb - ra;
    return (b.year ?? 0) - (a.year ?? 0);
  });
}

/** Fetches live keyless Cinemeta/IMDb search results sorted highest-rated first. */
export async function searchCinemetaCatalog(query: string): Promise<readonly MovieItem[]> {
  const encoded = encodeURIComponent(query.trim());
  if (!encoded) return [];
  const [moviesData, seriesData] = await Promise.all([
    fetchJson(`${CINEMETA_BASE}/catalog/movie/top/search=${encoded}.json`),
    fetchJson(`${CINEMETA_BASE}/catalog/series/top/search=${encoded}.json`),
  ]);
  const seen = new Set<string>();
  const out: MovieItem[] = [];
  const pushAll = (data: Record<string, unknown> | null, kind: MovieKind) => {
    const metas = Array.isArray(data?.metas) ? data.metas : [];
    for (const raw of metas) {
      if (!raw || typeof raw !== 'object') continue;
      const item = parseCinemetaMeta(raw as Record<string, unknown>, kind);
      if (item && !seen.has(item.imdbId)) {
        seen.add(item.imdbId);
        out.push(item);
      }
    }
  };
  pushAll(moviesData, 'movie');
  pushAll(seriesData, 'series');
  return sortByRatingDesc(out);
}

/** Fetches full live metadata (including official trailers, cast, director, seasons & episodes). */
export async function fetchCinemetaDetail(
  imdbId: string,
  kind: MovieKind,
): Promise<MovieItem | null> {
  if (!imdbId.startsWith('tt')) return null;
  const data = await fetchJson(`${CINEMETA_BASE}/meta/${kind}/${encodeURIComponent(imdbId)}.json`);
  const meta = data?.meta;
  if (!meta || typeof meta !== 'object') return null;
  return parseCinemetaMeta(meta as Record<string, unknown>, kind);
}
