/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { searchCinemetaCatalog } from './cinemeta.js';
import { probePosterUrl, resolveFallbackPoster } from './ratings.js';
import type { CinemaRegionInfo, MovieItem } from './types.js';

export interface ScheduledRelease {
  readonly isoDate: string;
  readonly title: string;
  readonly studio: string;
  readonly isMajorTheatrical: boolean;
}

const MAJOR_THEATRICAL_STUDIOS = [
  'warner bros',
  'marvel studios',
  'walt disney',
  'pixar',
  'universal pictures',
  'paramount pictures',
  'sony pictures',
  'columbia pictures',
  'tristar',
  '20th century',
  'searchlight',
  'focus features',
  'a24',
  'lionsgate',
  'metro-goldwyn-mayer',
  'amazon mgm',
  'united artists',
  'neon',
  'miramax',
  'dreamworks',
  'illumination',
  'blumhouse',
  'new line cinema',
  'dc studios',
  'lucasfilm',
  'vertical',
  'black bear',
];

const STREAMING_ONLY_STUDIOS = ['netflix', 'apple tv', 'hulu', 'disney+', 'prime video', 'peacock'];

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function parseIsoDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const m = raw.trim().match(/^((?:19|20)\d{2})-(\d{2})-(\d{2})/);
  if (!m?.[1] || !m[2] || !m[3]) return undefined;
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function isoDateToUtcMs(isoDate: string): number {
  const clean = parseIsoDate(isoDate);
  if (!clean) return Number.NaN;
  return Date.parse(`${clean}T00:00:00Z`);
}

export function todayIsoUtc(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Formats an ISO date cleanly as `Dec 25`, `Jan 6`, or `Feb 5, 2028` when in a different year. */
export function formatShortReleaseDate(isoDate: string, nowMs = Date.now()): string {
  const clean = parseIsoDate(isoDate);
  if (!clean) return '';
  const [yStr, mStr, dStr] = clean.split('-');
  const y = Number.parseInt(yStr!, 10);
  const m = Number.parseInt(mStr!, 10);
  const d = Number.parseInt(dStr!, 10);
  const nowYear = new Date(nowMs).getUTCFullYear();
  const mon = MONTHS_SHORT[m - 1] ?? mStr;
  return y === nowYear ? `${mon} ${d}` : `${mon} ${d}, ${y}`;
}

/** Returns true when an episode release timestamp is strictly after today (UTC). */
export function isEpisodeUnreleased(released?: string, nowMs = Date.now()): boolean {
  if (!released) return false;
  const iso = parseIsoDate(released);
  if (!iso) return false;
  const ts = isoDateToUtcMs(iso);
  const todayStart = isoDateToUtcMs(todayIsoUtc(nowMs));
  return Number.isFinite(ts) && ts >= todayStart + 86_400_000;
}

/** Formats an episode air date for display (`Dec 26`, `Jan 11`, `Jan 11, 2027`). */
export function formatEpisodeAirDate(released?: string, nowMs = Date.now()): string | undefined {
  if (!released) return undefined;
  const iso = parseIsoDate(released);
  if (!iso) return undefined;
  return formatShortReleaseDate(iso, nowMs);
}

/** Compact countdown badge for upcoming theatrical films (`Tomorrow`, `In 5d`, `In 3w`, `May 2027`). */
export function formatUpcomingBadge(isoDate: string, nowMs = Date.now()): string {
  const ts = isoDateToUtcMs(isoDate);
  if (!Number.isFinite(ts)) return '';
  const todayStart = isoDateToUtcMs(todayIsoUtc(nowMs));
  const diffDays = Math.round((ts - todayStart) / 86_400_000);
  if (diffDays <= 0) return 'Opens today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays < 14) return `In ${diffDays}d`;
  if (diffDays < 45) return `In ${Math.round(diffDays / 7)}w`;
  const [yStr, mStr] = isoDate.split('-');
  const mon = MONTHS_SHORT[Number.parseInt(mStr!, 10) - 1] ?? mStr;
  return `${mon} ${yStr}`;
}

/** Compact "since" date label for currently playing films (`Today`, `Since Dec 25`). */
export function formatNowPlayingBadge(isoDate: string, nowMs = Date.now()): string {
  const ts = isoDateToUtcMs(isoDate);
  if (!Number.isFinite(ts)) return '';
  const todayStart = isoDateToUtcMs(todayIsoUtc(nowMs));
  const diffDays = Math.round((todayStart - ts) / 86_400_000);
  if (diffDays <= 0) return 'Opens today';
  const [yStr, mStr, dStr] = isoDate.split('-');
  const mon = MONTHS_SHORT[Number.parseInt(mStr!, 10) - 1] ?? mStr;
  const d = Number.parseInt(dStr!, 10);
  const nowYear = new Date(nowMs).getUTCFullYear();
  const suffix = Number.parseInt(yStr!, 10) === nowYear ? '' : ` ${yStr}`;
  return `Since ${mon} ${d}${suffix}`;
}

function normalizeKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, ' ')
    .trim();
}

function titlesRoughlyMatch(a: string, b: string): boolean {
  const ka = normalizeKey(a);
  const kb = normalizeKey(b);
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
 * Pure parser for Wikipedia's `List_of_American_films_of_${year}` wikitables.
 * Extracts exact opening dates (`YYYY-MM-DD`), titles, studio names, and whether the release
 * is a major theatrical studio title (excluding streaming-only originals).
 */
export function parseWikipediaReleaseTable(wikitext: string, year: number): ScheduledRelease[] {
  const rows = wikitext.split(/\n\|-/);
  let month = 0;
  let day = 0;
  const out: ScheduledRelease[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const mMatch = row.match(/data-sort-value="(\d{2})"/);
    if (mMatch?.[1]) {
      month = Number.parseInt(mMatch[1], 10);
      day = 0;
    }
    const dMatch = row.match(/\|\s*'''(\d{1,2})'''/);
    if (dMatch?.[1]) day = Number.parseInt(dMatch[1], 10);
    if (month < 1 || month > 12 || day < 1 || day > 31) continue;

    const tMatch = row.match(/''\[\[(?:[^\]|]+\|)?([^\]]+)\]\]''/);
    if (!tMatch?.[1]) continue;
    const title = tMatch[1].trim();
    if (!title || /^untitled\b/i.test(title)) continue;

    const afterTitle = row.slice((tMatch.index ?? 0) + tMatch[0].length);
    const rawStudio = afterTitle.split('||')[1] ?? '';
    const studio = rawStudio
      .replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, '$1')
      .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const studioLow = studio.toLowerCase();
    const isStreamingOnly = STREAMING_ONLY_STUDIOS.some((s) => studioLow.includes(s));
    const isMajorTheatrical =
      !isStreamingOnly && MAJOR_THEATRICAL_STUDIOS.some((s) => studioLow.includes(s));

    const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dedup = `${isoDate}:${normalizeKey(title)}`;
    if (seen.has(dedup)) continue;
    seen.add(dedup);
    out.push({ isoDate, title, studio: studio.split('/')[0]?.trim() || studio, isMajorTheatrical });
  }
  return out;
}

const wikiScheduleCache = new Map<number, readonly ScheduledRelease[]>();

/** Fetches the fast CORS-enabled Wikipedia theatrical calendar for `year` (~600ms). */
export async function fetchWikipediaReleaseCalendar(
  year: number,
): Promise<readonly ScheduledRelease[]> {
  const cached = wikiScheduleCache.get(year);
  if (cached) return cached;
  if (typeof fetch !== 'function') return [];
  const url =
    `https://en.wikipedia.org/w/api.php?action=parse&page=List_of_American_films_of_${year}` +
    `&prop=wikitext&format=json&origin=*`;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), 5000) : undefined;
  try {
    const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      readonly parse?: { readonly wikitext?: { readonly '*'?: string } };
    };
    const wt = json.parse?.wikitext?.['*'];
    if (!wt) return [];
    const parsed = parseWikipediaReleaseTable(wt, year);
    wikiScheduleCache.set(year, parsed);
    return parsed;
  } catch {
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Selects a balanced chronological slate of upcoming theatrical releases across the next 12 months
 * (`now + 1d` .. `now + 365d`), prioritizing major studios and keeping soonest premieres first.
 */
export function selectUpcomingSlate(
  releases: readonly ScheduledRelease[],
  nowMs = Date.now(),
  limit = 18,
): readonly ScheduledRelease[] {
  const todayStart = isoDateToUtcMs(todayIsoUtc(nowMs));
  const minMs = todayStart + 86_400_000;
  const maxMs = todayStart + 366 * 86_400_000;

  const valid = releases
    .filter((r) => {
      const ts = isoDateToUtcMs(r.isoDate);
      return Number.isFinite(ts) && ts >= minMs && ts <= maxMs;
    })
    .sort((a, b) => a.isoDate.localeCompare(b.isoDate));

  // Group by YYYY-MM so near-term months get 2-3 picks and later months across the full year stay represented
  const byMonth = new Map<string, ScheduledRelease[]>();
  for (const r of valid) {
    const ym = r.isoDate.slice(0, 7);
    const arr = byMonth.get(ym) ?? [];
    arr.push(r);
    byMonth.set(ym, arr);
  }

  const picked: ScheduledRelease[] = [];
  const months = [...byMonth.keys()].sort();
  months.forEach((ym, idx) => {
    const bucket = byMonth.get(ym) ?? [];
    const cap = idx < 2 ? 3 : 2;
    const majors = bucket.filter((b) => b.isMajorTheatrical);
    const rest = bucket.filter((b) => !b.isMajorTheatrical);
    const chosen = [...majors, ...rest].slice(0, cap);
    picked.push(...chosen);
  });

  return picked.sort((a, b) => a.isoDate.localeCompare(b.isoDate)).slice(0, limit);
}

/**
 * Strictly filters & sorts currently-playing ("In Theaters") films:
 * keeps ONLY releases within the last `maxAgeDays` (default 75 days) up to today,
 * deduplicates by IMDb ID / title, and sorts NEWEST FIRST (`DESC(releaseDate)`).
 */
export function filterAndSortNowPlaying(
  items: readonly MovieItem[],
  nowMs = Date.now(),
  maxAgeDays = 75,
): readonly MovieItem[] {
  const todayStart = isoDateToUtcMs(todayIsoUtc(nowMs));
  const minMs = todayStart - maxAgeDays * 86_400_000;
  const maxMs = todayStart + 86_400_000 - 1;

  const byId = new Map<string, MovieItem>();
  const seenTitles = new Set<string>();

  const candidates = items
    .filter((item) => {
      if (item.kind !== 'movie' || !item.releaseDate) return false;
      const ts = isoDateToUtcMs(item.releaseDate);
      return Number.isFinite(ts) && ts >= minMs && ts <= maxMs;
    })
    .sort((a, b) => {
      const dateCmp = (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '');
      if (dateCmp !== 0) return dateCmp;
      return (b.rating ?? 0) - (a.rating ?? 0);
    });

  for (const item of candidates) {
    const titleKey = normalizeKey(item.title);
    if (byId.has(item.imdbId) || seenTitles.has(titleKey)) continue;
    byId.set(item.imdbId, { ...item, isUpcoming: false });
    seenTitles.add(titleKey);
  }
  return [...byId.values()];
}

/**
 * Fetches upcoming theatrical movies for the next 12 months (`today + 1d` .. `+365d`),
 * sorted strictly SOONEST FIRST, resolved against Cinemeta/IMDb for real `live.metahub.space`
 * posters, backdrops, synopses, and official trailers.
 */
export async function fetchUpcomingTheatricalReleases(
  region: CinemaRegionInfo,
  options?: { readonly nowMs?: number; readonly limit?: number },
): Promise<readonly MovieItem[]> {
  const nowMs = options?.nowMs ?? Date.now();
  const limit = options?.limit ?? 18;
  const nowDate = new Date(nowMs);
  const currentYear = nowDate.getUTCFullYear();
  const needNextYear = nowDate.getUTCMonth() >= 1;

  const [thisYearCal, nextYearCal] = await Promise.all([
    fetchWikipediaReleaseCalendar(currentYear),
    needNextYear ? fetchWikipediaReleaseCalendar(currentYear + 1) : Promise.resolve([]),
  ]);
  const slate = selectUpcomingSlate([...thisYearCal, ...nextYearCal], nowMs, limit + 6);
  if (slate.length === 0) return [];

  const resolved = await Promise.all(
    slate.map(async (entry): Promise<MovieItem | null> => {
      try {
        const hits = await searchCinemetaCatalog(entry.title);
        const targetYear = Number.parseInt(entry.isoDate.slice(0, 4), 10);
        const match =
          hits.find(
            (h) =>
              h.kind === 'movie' &&
              titlesRoughlyMatch(h.title, entry.title) &&
              Math.abs(h.year - targetYear) <= 1,
          ) ??
          hits.find(
            (h) => h.kind === 'movie' && normalizeKey(h.title) === normalizeKey(entry.title),
          );
        if (!match) return null;
        let poster = match.poster;
        if (poster && !(await probePosterUrl(poster))) {
          poster = await resolveFallbackPoster(match.title, targetYear);
        } else if (!poster) {
          poster = await resolveFallbackPoster(match.title, targetYear);
        }
        return {
          ...match,
          poster,
          year: targetYear,
          releaseDate: entry.isoDate,
          isUpcoming: true,
          theaterChain: region.primaryChain,
          showtimesUrl: `${region.showtimesBaseUrl}${encodeURIComponent(match.title)}`,
        };
      } catch {
        return null;
      }
    }),
  );

  const seen = new Set<string>();
  const out: MovieItem[] = [];
  for (const item of resolved) {
    if (!item || seen.has(item.imdbId)) continue;
    seen.add(item.imdbId);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out.sort((a, b) => (a.releaseDate ?? '').localeCompare(b.releaseDate ?? ''));
}

/** Splits regional chart + dated new releases + upcoming calendar into strict Now Playing and Coming Soon slates. */
export function buildTheatricalWindows(
  region: CinemaRegionInfo,
  regionalChart: readonly MovieItem[],
  globalNewReleases: readonly MovieItem[],
  upcomingReleases: readonly MovieItem[],
  nowMs = Date.now(),
): { readonly inTheaters: readonly MovieItem[]; readonly comingSoon: readonly MovieItem[] } {
  const todayStart = isoDateToUtcMs(todayIsoUtc(nowMs));
  const regionalById = new Map(regionalChart.map((m) => [m.imdbId, m]));
  const taggedNew = globalNewReleases.map((m) => {
    const reg = regionalById.get(m.imdbId);
    return {
      ...m,
      localizedTitle: reg?.localizedTitle ?? m.localizedTitle,
      previewVideoUrl: reg?.previewVideoUrl ?? m.previewVideoUrl,
      theaterChain: region.primaryChain,
      showtimesUrl: `${region.showtimesBaseUrl}${encodeURIComponent(m.title)}`,
    };
  });

  const combined = [...taggedNew, ...regionalChart];
  let inTheaters = filterAndSortNowPlaying(combined, nowMs, 75);
  if (inTheaters.length < 6) inTheaters = filterAndSortNowPlaying(combined, nowMs, 120);
  if (inTheaters.length === 0) {
    inTheaters = [...taggedNew].sort((a, b) =>
      (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''),
    );
  }

  const futureFromRegional = regionalChart
    .filter((m) => {
      if (!m.releaseDate) return false;
      const ts = isoDateToUtcMs(m.releaseDate);
      return Number.isFinite(ts) && ts > todayStart + 86_400_000 - 1;
    })
    .map((m) => ({ ...m, isUpcoming: true }));

  const seen = new Set<string>();
  const comingSoon: MovieItem[] = [];
  for (const m of [...futureFromRegional, ...upcomingReleases]) {
    if (seen.has(m.imdbId)) continue;
    seen.add(m.imdbId);
    comingSoon.push(m);
  }
  comingSoon.sort((a, b) => (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999'));
  return { inTheaters, comingSoon };
}
