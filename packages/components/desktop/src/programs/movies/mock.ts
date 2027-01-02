/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  fetchCinemetaCatalog,
  fetchCinemetaDetail,
  fetchCinemetaNewReleases,
  searchCinemetaCatalog,
  sortByRatingDesc,
} from './cinemeta.js';
import { SEED_CATALOG } from './mock-catalog.js';
import {
  type ExternalRatings,
  fetchWikidataRatingsBatch,
  mergeExternalRatings,
} from './ratings.js';
import { rankLocalRecommendations } from './recommender.js';
import {
  detectCinemaRegion,
  fetchItunesPreviewUrl,
  fetchRegionalTheatricalChart,
  resolveCinemaRegion,
} from './region.js';
import { buildTheatricalWindows, fetchUpcomingTheatricalReleases } from './schedule.js';
import type {
  CinemaRegionInfo,
  LampaPluginConfig,
  MovieAccountsState,
  MovieItem,
  MovieProvider,
  MovieRow,
  RecommenderSignalInput,
  WatchProgressEntry,
} from './types.js';

function isLiveMetadataDefault(): boolean {
  if (typeof fetch !== 'function') return false;
  const proc = (
    globalThis as {
      readonly process?: { readonly env?: Readonly<Record<string, string | undefined>> };
    }
  ).process;
  if (proc?.env?.VITEST || proc?.env?.NODE_ENV === 'test') return false;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return !/happy-dom|jsdom/i.test(ua);
}

interface LiveFeeds {
  readonly region: CinemaRegionInfo;
  readonly hero?: MovieItem;
  readonly inTheaters: readonly MovieItem[];
  readonly comingSoon: readonly MovieItem[];
  readonly trendingMovies: readonly MovieItem[];
  readonly trendingSeries: readonly MovieItem[];
  readonly sciFi: readonly MovieItem[];
  readonly all: readonly MovieItem[];
}

function applyRatings(
  list: readonly MovieItem[],
  ratingsMap: ReadonlyMap<string, ExternalRatings>,
): readonly MovieItem[] {
  return list.map((item) => mergeExternalRatings(item, ratingsMap.get(item.imdbId)));
}

/**
 * Honest Browser Demo Cinema provider — ZERO fabricated connectors, ZERO fake Jellyfin/CUB/Local
 * accounts, ZERO fake watch history. Displays region-aware In Theaters charts (Cineplex, AMC,
 * Multiplex, Kinowelt, ODEON, Pathé, etc. + Global fallback), live keyless IMDb/Cinemeta trending
 * movies & series, Rotten Tomatoes & Metacritic scores, search, and playable official trailers.
 */
export function createMockMediaProvider(options?: {
  readonly liveMetadata?: boolean;
  readonly noSeedFallback?: boolean;
  readonly regionCode?: string;
}): MovieProvider {
  const liveMetadata = options?.liveMetadata ?? isLiveMetadataDefault();
  const noSeedFallback = options?.noSeedFallback ?? false;
  const watchlist = new Set<string>();
  const history = new Map<string, WatchProgressEntry>();
  const signals: RecommenderSignalInput[] = [];

  let accounts: MovieAccountsState = {
    jellyfinConnected: false,
    cubConnected: false,
    lampaPlugins: [],
    localFolders: [],
  };

  let detectedRegion: CinemaRegionInfo | null = null;
  let regionOverrideCode: string | null = options?.regionCode ?? null;
  let cachedFeeds: LiveFeeds | null = null;
  let feedsPromise: Promise<LiveFeeds> | null = null;

  const currentRegion = async (): Promise<CinemaRegionInfo> => {
    if (regionOverrideCode && regionOverrideCode !== 'AUTO') {
      return resolveCinemaRegion(
        regionOverrideCode,
        detectedRegion?.code === regionOverrideCode ? detectedRegion.city : undefined,
      );
    }
    if (!detectedRegion) {
      detectedRegion = await detectCinemaRegion({ live: liveMetadata });
    }
    return detectedRegion;
  };

  const loadFeeds = async (): Promise<LiveFeeds> => {
    const region = await currentRegion();
    if (!liveMetadata) {
      const movies = SEED_CATALOG.filter((i) => i.kind === 'movie').map((m) => ({
        ...m,
        theaterChain: region.primaryChain,
        showtimesUrl: `${region.showtimesBaseUrl}${encodeURIComponent(m.title)}`,
      }));
      const series = SEED_CATALOG.filter((i) => i.kind === 'series');
      return {
        region,
        hero: movies[0],
        inTheaters: movies,
        comingSoon: [],
        trendingMovies: movies,
        trendingSeries: series,
        sciFi: movies.filter((i) => i.genres.includes('Sci-Fi')),
        all: [...movies, ...series],
      };
    }
    if (cachedFeeds && cachedFeeds.region.code === region.code) return cachedFeeds;
    if (!feedsPromise) {
      const nowMs = Date.now();
      feedsPromise = Promise.all([
        fetchRegionalTheatricalChart(region, 16),
        fetchCinemetaNewReleases(undefined, 40),
        fetchUpcomingTheatricalReleases(region, { nowMs, limit: 18 }),
        fetchCinemetaCatalog('movie', undefined, 24),
        fetchCinemetaCatalog('series', undefined, 20),
        fetchCinemetaCatalog('movie', 'Sci-Fi', 18),
      ])
        .then(
          async ([
            regionalChart,
            globalNewReleases,
            upcomingReleases,
            trendingMovies,
            trendingSeries,
            sciFi,
          ]) => {
            const { inTheaters: inTheatersRaw, comingSoon: comingSoonRaw } = buildTheatricalWindows(
              region,
              regionalChart,
              globalNewReleases,
              upcomingReleases,
              nowMs,
            );

            const allMap = new Map<string, MovieItem>();
            for (const list of [
              inTheatersRaw,
              comingSoonRaw,
              trendingMovies,
              globalNewReleases,
              trendingSeries,
              sciFi,
            ]) {
              for (const item of list) {
                if (!allMap.has(item.imdbId)) allMap.set(item.imdbId, item);
              }
            }
            const allInitial =
              allMap.size > 0 ? [...allMap.values()] : noSeedFallback ? [] : [...SEED_CATALOG];

            const heroCandidate =
              inTheatersRaw.find(
                (m) => m.imdbId.startsWith('tt') && (m.previewVideoUrl || m.trailers?.length),
              ) ??
              inTheatersRaw.find((m) => m.imdbId.startsWith('tt')) ??
              trendingMovies.find((m) => m.trailers?.length && (m.rating ?? 0) >= 6.5) ??
              allInitial[0];

            const [heroDetailRaw, heroPreview, ratingsMap] = await Promise.all([
              heroCandidate && heroCandidate.imdbId.startsWith('tt')
                ? fetchCinemetaDetail(heroCandidate.imdbId, heroCandidate.kind).then((d) =>
                    d
                      ? {
                          ...heroCandidate,
                          ...d,
                          releaseDate: heroCandidate.releaseDate ?? d.releaseDate,
                          previewVideoUrl: heroCandidate.previewVideoUrl ?? d.previewVideoUrl,
                        }
                      : heroCandidate,
                  )
                : Promise.resolve(heroCandidate),
              heroCandidate && !heroCandidate.previewVideoUrl
                ? fetchItunesPreviewUrl(heroCandidate.title, region.code, heroCandidate.year)
                : Promise.resolve(heroCandidate?.previewVideoUrl),
              fetchWikidataRatingsBatch([
                ...(heroCandidate ? [heroCandidate.imdbId] : []),
                ...inTheatersRaw.slice(0, 12).map((m) => m.imdbId),
                ...trendingMovies.slice(0, 10).map((m) => m.imdbId),
                ...trendingSeries.slice(0, 4).map((m) => m.imdbId),
              ]),
            ]);

            const heroEnriched = heroDetailRaw
              ? mergeExternalRatings(
                  {
                    ...heroDetailRaw,
                    previewVideoUrl: heroDetailRaw.previewVideoUrl ?? heroPreview,
                    theaterChain: heroDetailRaw.theaterChain ?? region.primaryChain,
                    showtimesUrl:
                      heroDetailRaw.showtimesUrl ??
                      `${region.showtimesBaseUrl}${encodeURIComponent(heroDetailRaw.title)}`,
                  },
                  ratingsMap.get(heroDetailRaw.imdbId),
                )
              : undefined;

            if (heroEnriched) allMap.set(heroEnriched.imdbId, heroEnriched);
            const withHero = (list: readonly MovieItem[]): readonly MovieItem[] =>
              heroEnriched
                ? list.map((it) => (it.imdbId === heroEnriched.imdbId ? heroEnriched : it))
                : list;
            const inTheaters = applyRatings(withHero(inTheatersRaw), ratingsMap);
            const comingSoon = applyRatings(comingSoonRaw, ratingsMap);
            const movies = applyRatings(
              withHero(
                trendingMovies.length > 0
                  ? trendingMovies
                  : allInitial.filter((i) => i.kind === 'movie'),
              ),
              ratingsMap,
            );
            const series = applyRatings(
              trendingSeries.length > 0
                ? trendingSeries
                : allInitial.filter((i) => i.kind === 'series'),
              ratingsMap,
            );
            const sciFiRated = applyRatings(
              sciFi.length > 0 ? sciFi : allInitial.filter((i) => i.genres.includes('Sci-Fi')),
              ratingsMap,
            );
            const all = applyRatings([...allMap.values()], ratingsMap);

            const feeds: LiveFeeds = {
              region,
              hero: heroEnriched,
              inTheaters,
              comingSoon,
              trendingMovies: movies,
              trendingSeries: series,
              sciFi: sciFiRated,
              all,
            };
            cachedFeeds = feeds;
            return feeds;
          },
        )
        .catch(() =>
          noSeedFallback
            ? {
                region,
                hero: undefined,
                inTheaters: [],
                comingSoon: [],
                trendingMovies: [],
                trendingSeries: [],
                sciFi: [],
                all: [],
              }
            : {
                region,
                hero: SEED_CATALOG[0],
                inTheaters: SEED_CATALOG.filter((i) => i.kind === 'movie'),
                comingSoon: [],
                trendingMovies: SEED_CATALOG.filter((i) => i.kind === 'movie'),
                trendingSeries: SEED_CATALOG.filter((i) => i.kind === 'series'),
                sciFi: SEED_CATALOG.filter((i) => i.genres.includes('Sci-Fi')),
                all: SEED_CATALOG,
              },
        )
        .finally(() => {
          feedsPromise = null;
        });
    }
    return feedsPromise;
  };

  const hydrate = (items: readonly MovieItem[]): MovieItem[] =>
    items.map((item) => ({
      ...item,
      inWatchlist: watchlist.has(item.imdbId),
      progress: history.get(item.imdbId),
    }));

  return {
    mode: 'mock',
    setRegion: async (regionCode: string) => {
      regionOverrideCode = regionCode === 'AUTO' ? null : regionCode.toUpperCase();
      if (regionCode === 'AUTO') detectedRegion = null;
      cachedFeeds = null;
      feedsPromise = null;
    },
    loadHome: async () => {
      const feeds = await loadFeeds();
      const { region } = feeds;
      const rows: MovieRow[] = [];

      if (feeds.inTheaters.length > 0) {
        const placeLabel = region.city ? `${region.city}, ${region.country}` : region.country;
        rows.push({
          id: 'in-theaters',
          title: region.isGlobalFallback ? 'In Theaters Worldwide' : `In Theaters · ${placeLabel}`,
          reason: region.isGlobalFallback
            ? 'Newest releases in cinemas · sorted newest first'
            : `${region.chains.join(' · ')} — newest theatrical releases first`,
          items: hydrate(feeds.inTheaters.slice(0, 16)),
        });
      }
      if (feeds.comingSoon.length > 0) {
        rows.push({
          id: 'coming-soon',
          title: 'Coming Soon to Theaters',
          reason: region.isGlobalFallback
            ? 'Next 12 months · soonest premieres first'
            : `Upcoming at ${region.primaryChain} & cinemas — next 12 months, soonest first`,
          items: hydrate(feeds.comingSoon.slice(0, 18)),
        });
      }
      if (feeds.trendingMovies.length > 0) {
        rows.push({
          id: 'trending-movies',
          title: 'Trending Movies',
          reason: 'Most popular films on IMDb with Rotten Tomatoes & Metascore',
          items: hydrate(feeds.trendingMovies.slice(0, 16)),
        });
      }
      if (feeds.trendingSeries.length > 0) {
        rows.push({
          id: 'trending-series',
          title: 'Trending Series',
          reason: 'Top shows everyone is watching',
          items: hydrate(feeds.trendingSeries.slice(0, 16)),
        });
      }
      if (feeds.sciFi.length > 0) {
        rows.push({
          id: 'scifi-featured',
          title: 'Sci-Fi & Cinema Picks',
          items: hydrate(feeds.sciFi.slice(0, 14)),
        });
      }

      if (signals.length > 0) {
        const { rows: recRows } = rankLocalRecommendations(hydrate(feeds.all), signals);
        if (recRows[0]) rows.unshift(recRows[0]);
      }

      const hero = feeds.hero
        ? {
            ...feeds.hero,
            inWatchlist: watchlist.has(feeds.hero.imdbId),
            progress: history.get(feeds.hero.imdbId),
          }
        : undefined;

      return {
        region,
        hero,
        continueWatching: [],
        rows,
        items: hydrate(feeds.all),
      };
    },
    loadLibrary: async () => {
      const feeds = await loadFeeds();
      return hydrate(feeds.all).filter((i) => watchlist.has(i.imdbId));
    },
    loadDiscover: async (kind = 'all', genre) => {
      let items: readonly MovieItem[] = [];
      if (liveMetadata) {
        const [m, s] = await Promise.all([
          kind === 'all' || kind === 'movie'
            ? fetchCinemetaCatalog('movie', genre, 24)
            : Promise.resolve([]),
          kind === 'all' || kind === 'series'
            ? fetchCinemetaCatalog('series', genre, 20)
            : Promise.resolve([]),
        ]);
        items = [...m, ...s];
      }
      if (items.length === 0) {
        const feeds = await loadFeeds();
        items = feeds.all.filter((i) => {
          if (kind !== 'all' && i.kind !== kind) return false;
          if (genre && genre !== 'All' && !i.genres.includes(genre)) return false;
          return true;
        });
      }
      return hydrate(items);
    },
    search: async (query) => {
      const q = query.trim();
      if (!q) return [];
      const liveHits = liveMetadata ? await searchCinemetaCatalog(q) : [];
      if (liveHits.length > 0) return hydrate(sortByRatingDesc(liveHits));
      const ql = q.toLowerCase();
      const feeds = await loadFeeds();
      return hydrate(
        sortByRatingDesc(
          feeds.all.filter(
            (i) =>
              i.title.toLowerCase().includes(ql) ||
              i.genres.some((g) => g.toLowerCase().includes(ql)) ||
              i.directors.some((d) => d.toLowerCase().includes(ql)) ||
              i.cast.some((c) => c.toLowerCase().includes(ql)),
          ),
        ),
      );
    },
    loadDetail: async (imdbId, kind) => {
      const feeds = await loadFeeds();
      const base = feeds.all.find((i) => i.imdbId === imdbId);
      let resolvedId = imdbId;
      if (liveMetadata && !imdbId.startsWith('tt') && base) {
        const hits = await searchCinemetaCatalog(base.title);
        const match = hits.find((h) => h.kind === kind) ?? hits[0];
        if (match?.imdbId.startsWith('tt')) resolvedId = match.imdbId;
      }

      const [live, ratingsMap, previewUrl] = liveMetadata
        ? await Promise.all([
            resolvedId.startsWith('tt')
              ? fetchCinemetaDetail(resolvedId, kind)
              : Promise.resolve(null),
            resolvedId.startsWith('tt')
              ? fetchWikidataRatingsBatch([resolvedId])
              : Promise.resolve(new Map()),
            base && !base.previewVideoUrl
              ? fetchItunesPreviewUrl(base.title, feeds.region.code, base.year)
              : Promise.resolve(base?.previewVideoUrl),
          ])
        : [null, new Map(), base?.previewVideoUrl];

      const merged = live
        ? {
            ...base,
            ...live,
            previewVideoUrl: base?.previewVideoUrl ?? previewUrl ?? live.previewVideoUrl,
            theaterChain: base?.theaterChain,
            showtimesUrl: base?.showtimesUrl,
          }
        : base;
      if (!merged) throw new Error(`Title ${imdbId} not found`);

      const withRatings = mergeExternalRatings(merged, ratingsMap.get(merged.imdbId));
      return {
        ...withRatings,
        inWatchlist: watchlist.has(withRatings.imdbId),
        progress: history.get(withRatings.imdbId),
      };
    },
    resolveSources: async () => [],
    updateProgress: async (progress) => {
      history.set(progress.imdbId, progress);
    },
    toggleWatchlist: async (imdbId) => {
      if (watchlist.has(imdbId)) {
        watchlist.delete(imdbId);
        return false;
      }
      watchlist.add(imdbId);
      signals.push({ imdbId, eventType: 'watchlist_add', value: 1, createdAtMs: Date.now() });
      return true;
    },
    recordSignal: async (sig) => {
      signals.push({ ...sig, createdAtMs: sig.createdAtMs ?? Date.now() });
    },
    getAccounts: async () => accounts,
    loginJellyfin: async () => {
      throw new Error('Jellyfin connector requires YuzuOS Desktop (yuzu-mediad)');
    },
    logoutJellyfin: async () => accounts,
    loginCub: async () => {
      throw new Error('CUB / Lampa plugin bridge requires YuzuOS Desktop (yuzu-mediad)');
    },
    logoutCub: async () => accounts,
    saveLampaPlugins: async (plugins: readonly LampaPluginConfig[]) => {
      accounts = { ...accounts, lampaPlugins: [...plugins] };
      return accounts;
    },
    saveLocalFolders: async (folders) => {
      accounts = { ...accounts, localFolders: [...folders] };
      return accounts;
    },
  };
}
