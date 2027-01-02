/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  buildTheatricalWindows,
  detectCinemaRegion,
  fetchCinemetaNewReleases,
  fetchItunesPreviewUrl,
  fetchRegionalTheatricalChart,
  fetchUpcomingTheatricalReleases,
  fetchWikidataRatingsBatch,
  mergeExternalRatings,
  resolveCinemaRegion,
  type CinemaRegionInfo,
  type LampaPluginConfig,
  type MovieAccountsState,
  type MovieDownloadEntry,
  type MovieHomeFeed,
  type MovieItem,
  type MovieKind,
  type MovieProvider,
  type MovieRow,
  type MovieSourceOption,
  type RecommenderSignalInput,
  type WatchProgressEntry,
} from '@kgx/desktop/programs';
import { systemFolder } from '../../apps/folders.js';
import { createUnixRpcClient, probeUnixSocket, yuzuRuntimeSocket } from '../continuity/ipc.js';

function defaultMediadBin(env: NodeJS.ProcessEnv): string {
  const fromSystem = systemFolder(env, 'dist/daemons/yuzu-mediad');
  const hereUrl: string | undefined = import.meta.url;
  const here = hereUrl ? dirname(fileURLToPath(hereUrl)) : undefined;
  const candidates = [
    ...(fromSystem ? [fromSystem] : []),
    ...(here
      ? [
          resolve(here, '../../../dist/daemons/yuzu-mediad'),
          resolve(here, '../../daemons/yuzu-mediad'),
        ]
      : []),
    '/usr/libexec/yuzu-mediad',
  ];
  return candidates.find((p) => existsSync(p)) ?? candidates[0]!;
}

function defaultWorkerPath(env: NodeJS.ProcessEnv): string {
  const fromSystem = systemFolder(env, 'dist/daemons/lampa-worker.mjs');
  const hereUrl: string | undefined = import.meta.url;
  const here = hereUrl ? dirname(fileURLToPath(hereUrl)) : undefined;
  const candidates = [
    ...(fromSystem ? [fromSystem] : []),
    ...(here
      ? [
          resolve(here, '../../../dist/daemons/lampa-worker.mjs'),
          resolve(here, './lampa-worker.mjs'),
        ]
      : []),
    '/usr/lib/yuzuos/lampa-worker.mjs',
  ];
  return candidates.find((p) => existsSync(p)) ?? candidates[0]!;
}

/**
 * Real Linux Movies provider bound strictly to `$XDG_RUNTIME_DIR/yuzu/mediad.sock` (`yuzu-mediad`).
 * Never silently falls back to mock data on Linux.
 */
export function createNativeMediaProvider(
  env: NodeJS.ProcessEnv = process.env,
  report: (msg: string) => void = (msg) => console.error(`yuzu-mediad: ${msg}`),
): MovieProvider {
  const socketPath = yuzuRuntimeSocket('mediad.sock', 'YUZU_MEDIAD_SOCKET', env);
  const binaryPath = defaultMediadBin(env);
  const workerPath = defaultWorkerPath(env);

  const ensureRunning = async (): Promise<boolean> => {
    if (await probeUnixSocket(socketPath)) return true;
    if (!existsSync(binaryPath)) {
      report(`yuzu-mediad binary not found at ${binaryPath}`);
      return false;
    }
    try {
      const child = spawn(binaryPath, [], {
        env: {
          ...env,
          YUZU_MEDIAD_SOCKET: socketPath,
          YUZU_LAMPA_WORKER: workerPath,
        },
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    } catch (err) {
      report(`failed to start yuzu-mediad: ${String(err)}`);
      return false;
    }
    for (let i = 0; i < 25; i += 1) {
      await new Promise((r) => setTimeout(r, 120));
      if (await probeUnixSocket(socketPath)) return true;
    }
    return false;
  };

  const rpc = createUnixRpcClient({ socketPath, binaryPath, ensureRunning, report });

  // Persist live theatrical slate to disk so In Theaters & Coming Soon work offline.
  let regionOverride: string | null = null;
  const theatricalFile = resolve(
    env.XDG_DATA_HOME ?? resolve(homedir(), '.local/share'),
    'yuzu-mediad',
    'theatrical.json',
  );
  type TheatricalCache = {
    readonly at: number;
    readonly region: CinemaRegionInfo;
    readonly inTheaters: readonly MovieItem[];
    readonly comingSoon: readonly MovieItem[];
    readonly hero?: MovieItem;
  };
  let theatricalCache: TheatricalCache | null = null;
  try {
    if (existsSync(theatricalFile)) {
      theatricalCache = JSON.parse(readFileSync(theatricalFile, 'utf8')) as TheatricalCache;
    }
  } catch { /* ignore corrupted cache */ }
  const saveTheatrical = (data: TheatricalCache): void => {
    try {
      mkdirSync(dirname(theatricalFile), { recursive: true });
      writeFileSync(theatricalFile, JSON.stringify(data));
    } catch { /* ignore */ }
  };

  const loadTheatrical = async () => {
    const wantCode = regionOverride && regionOverride !== 'AUTO' ? regionOverride : null;
    if (
      theatricalCache &&
      Date.now() - theatricalCache.at < 10 * 60_000 &&
      (!wantCode || theatricalCache.region.code === wantCode)
    ) {
      return theatricalCache;
    }
    try {
      const region = wantCode
        ? resolveCinemaRegion(wantCode)
        : await detectCinemaRegion({ live: true });
      const nowMs = Date.now();
      const [regionalChart, globalNewReleases, upcomingReleases] = await Promise.all([
        fetchRegionalTheatricalChart(region, 16),
        fetchCinemetaNewReleases(undefined, 40),
        fetchUpcomingTheatricalReleases(region, { nowMs, limit: 18 }),
      ]);
      const { inTheaters: inRaw, comingSoon: csRaw } = buildTheatricalWindows(
        region,
        regionalChart,
        globalNewReleases,
        upcomingReleases,
        nowMs,
      );
      const heroPick = inRaw.find((m) => m.imdbId.startsWith('tt')) ?? inRaw[0];
      const [ratingsMap, previewUrl] = await Promise.all([
        fetchWikidataRatingsBatch([
          ...inRaw.slice(0, 12).map((m) => m.imdbId),
          ...csRaw.slice(0, 4).map((m) => m.imdbId),
        ]),
        heroPick && !heroPick.previewVideoUrl
          ? fetchItunesPreviewUrl(heroPick.title, region.code, heroPick.year)
          : Promise.resolve(heroPick?.previewVideoUrl),
      ]);
      const applyR = (list: readonly MovieItem[]) =>
        list.map((m) => mergeExternalRatings(m, ratingsMap.get(m.imdbId)));
      const inTheaters = applyR(inRaw);
      const comingSoon = applyR(csRaw);
      const hero = heroPick
        ? mergeExternalRatings(
            {
              ...heroPick,
              previewVideoUrl: heroPick.previewVideoUrl ?? previewUrl,
              theaterChain: heroPick.theaterChain ?? region.primaryChain,
              showtimesUrl:
                heroPick.showtimesUrl ??
                `${region.showtimesBaseUrl}${encodeURIComponent(heroPick.title)}`,
            },
            ratingsMap.get(heroPick.imdbId),
          )
        : undefined;
      theatricalCache = { at: Date.now(), region, inTheaters, comingSoon, hero };
      saveTheatrical(theatricalCache);
      return theatricalCache;
    } catch {
      return theatricalCache;
    }
  };

  return {
    mode: 'native',
    pairing: {
      start: (provider,serverUrl,mirror) => rpc.call('accounts.pair',{provider,serverUrl,mirror},21000),
      poll: (id) => rpc.call('accounts.poll',{id},26000),
      cancel: async (id) => { await rpc.call('accounts.cancel',{id}); },
      mirrors: () => rpc.call('accounts.mirrors',{}),
    },
    syncCub: () => rpc.call('accounts.cub_sync',{},34000),
    setRegion: async (regionCode: string) => {
      regionOverride = regionCode === 'AUTO' ? null : regionCode.toUpperCase();
      theatricalCache = null;
    },
    loadHome: async () => {
      const theatricalPromise = loadTheatrical();
      const [base, theatrical] = await Promise.all([
        rpc.call<MovieHomeFeed>('catalog.home', {}, 8_000),
        Promise.race([
          theatricalPromise,
          new Promise<typeof theatricalCache>((r) => setTimeout(() => r(theatricalCache), 2_500)),
        ]),
      ]);
      if (!theatrical) return base;
      const { region, inTheaters, comingSoon } = theatrical;
      const hasOnline = base.items.some((i) => i.availableProviders.includes('lampa'));
      const tag = (list: readonly MovieItem[]): MovieItem[] =>
        hasOnline
          ? list.map((m) =>
              m.availableProviders.includes('lampa')
                ? m
                : { ...m, availableProviders: [...m.availableProviders, 'lampa'] },
            )
          : [...list];
      const extraRows: MovieRow[] = [];
      if (inTheaters.length > 0) {
        const placeLabel = region.city ? `${region.city}, ${region.country}` : region.country;
        extraRows.push({
          id: 'in-theaters',
          title: region.isGlobalFallback ? 'In Theaters Worldwide' : `In Theaters · ${placeLabel}`,
          reason: region.isGlobalFallback
            ? 'Newest releases in cinemas · sorted newest first'
            : `${region.chains.join(' · ')} — newest theatrical releases first`,
          items: tag(inTheaters.slice(0, 16)),
        });
      }
      if (comingSoon.length > 0) {
        extraRows.push({
          id: 'coming-soon',
          title: 'Coming Soon to Theaters',
          reason: region.isGlobalFallback
            ? 'Next 12 months · soonest premieres first'
            : `Upcoming at ${region.primaryChain} & cinemas — next 12 months`,
          items: tag(comingSoon.slice(0, 18)),
        });
      }
      const rows: MovieRow[] = [...extraRows, ...base.rows.filter((r) => r.id !== 'in-theaters' && r.id !== 'coming-soon')];
      const byId = new Map<string, MovieItem>();
      for (const it of [...base.items, ...tag(inTheaters), ...tag(comingSoon)]) {
        if (!byId.has(it.imdbId)) byId.set(it.imdbId, it);
      }
      const hero = base.hero ?? (theatrical.hero ? tag([theatrical.hero])[0] : undefined);
      return { ...base, region, hero, rows, items: [...byId.values()] };
    },
    loadLibrary: async () => {
      const res = await rpc.call<{ readonly items: readonly MovieItem[] }>(
        'library.list',
        {},
        15_000,
      );
      return res.items;
    },
    loadDiscover: async (kind = 'all', genre) => {
      const res = await rpc.call<{ readonly items: readonly MovieItem[] }>(
        'catalog.discover',
        { kind, ...(genre ? { genre } : {}) },
        15_000,
      );
      return res.items;
    },
    search: async (query) => {
      const res = await rpc.call<{ readonly items: readonly MovieItem[] }>(
        'search.query',
        { query },
        12_000,
      );
      return res.items;
    },
    loadDetail: async (imdbId: string, kind: MovieKind, lang?: string) => {
      const res = await rpc.call<{ readonly item: MovieItem }>(
        'meta.detail',
        { imdbId, kind, ...(lang ? { lang } : {}) },
        12_000,
      );
      return res.item;
    },
    resolveSources: async (item: MovieItem, season?: number, episode?: number) => {
      const res = await rpc.call<{
        readonly sources: readonly MovieSourceOption[];
        readonly lampa?: { readonly status: string; readonly providers?: readonly string[] };
      }>(
        'sources.resolve',
        {
          imdbId: item.imdbId,
          title: item.title,
          year: item.year,
          ...(item.releaseDate ? { releaseDate: item.releaseDate } : {}),
          ...(item.tmdbId ? { tmdbId: item.tmdbId } : {}),
          ...(item.kinopoiskId ? { kinopoiskId: item.kinopoiskId } : {}),
          ...(item.preferredLampaSource ? { lampaSource: item.preferredLampaSource } : {}),
          ...(item.preferredLampaVoice ? { lampaVoice: item.preferredLampaVoice } : {}),
          jellyfinId: item.jellyfinId,
          localPath: item.localPath,
          ...(season !== undefined ? { season } : {}),
          ...(episode !== undefined ? { episode } : {}),
        },
        55_000,
      );
      const status = res.lampa?.status;
      if (
        res.sources.length === 0 &&
        status &&
        status !== 'no_plugins' &&
        status !== 'no_offers' &&
        status !== 'cancelled' &&
        status !== 'deferred'
      ) {
        const messages: Readonly<Record<string, string>> = {
          authorization_required: 'Your online source extension needs sign-in confirmation.',
          account_changed: 'Account session changed. Try again.',
          worker_missing: 'Online source runtime is missing from this installation.',
          timeout: 'Source lookup timed out. Try again.',
          ticket_timeout: 'Account authorization timed out. Try again.',
          ticket_failed: 'Could not authorize the connected source extension.',
          offers_only: 'Sources were found, but no playable stream was returned.',
          plugin_load_failed: 'The connected source extension could not load.',
          plugin_failed: 'The connected source extension reported an error.',
          worker_busy: 'Another source lookup is already running.',
          worker_failed: 'The source runtime stopped unexpectedly.',
          worker_invalid_reply: 'The source runtime returned an invalid response.',
          sandbox_unavailable: 'The Cinema source sandbox is unavailable on this system.',
          unresolved: 'No playable stream was returned for this title.',
        };
        throw new Error(messages[status] ?? 'Source lookup failed.');
      }
      const existingServers = new Set(
        res.sources
          .filter((s) => s.provider === 'lampa')
          .map((s) => (s.server ?? s.label).trim().toLowerCase()),
      );
      const seenExtras = new Set<string>(existingServers);
      const discoveredExtras: MovieSourceOption[] = [];
      for (const raw of res.lampa?.providers ?? []) {
        const name = raw.trim();
        const key = name.toLowerCase();
        if (!name || seenExtras.has(key)) continue;
        seenExtras.add(key);
        discoveredExtras.push({
          id: `online-provider-${discoveredExtras.length}-${key.replace(/[^a-z0-9]+/g, '-')}`,
          label: name,
          provider: 'lampa',
          server: name,
          quality: 'Auto',
          url: '',
          detail: 'Select to load streams',
          audioTracks: [],
          subtitleTracks: [],
        });
      }
      return discoveredExtras.length > 0 ? [...res.sources, ...discoveredExtras] : res.sources;
    },
    updateProgress: async (progress: WatchProgressEntry) => {
      await rpc.call('history.update', { ...progress }, 8000);
    },
    toggleWatchlist: async (imdbId: string) => {
      const res = await rpc.call<{ readonly inWatchlist: boolean }>(
        'watchlist.toggle',
        { imdbId },
        6000,
      );
      return res.inWatchlist;
    },
    recordSignal: async (signal: RecommenderSignalInput) => {
      await rpc.call('recommender.signal', { ...signal }, 5000);
    },
    getAccounts: () => rpc.call<MovieAccountsState>('accounts.status', {}, 6000),
    loginJellyfin: (serverUrl, username, password) =>
      rpc.call<MovieAccountsState>(
        'accounts.jellyfin_login',
        { serverUrl, username, password },
        15_000,
      ),
    logoutJellyfin: () => rpc.call<MovieAccountsState>('accounts.jellyfin_logout', {}, 6000),
    loginCub: async (input) => {
      const res = await rpc.call<{
        readonly accounts: MovieAccountsState;
        readonly syncedPlugins: number;
      }>('accounts.cub_login', input, 18_000);
      return res;
    },
    logoutCub: () => rpc.call<MovieAccountsState>('accounts.cub_logout', {}, 6000),
    saveLampaPlugins: (plugins: readonly LampaPluginConfig[]) =>
      rpc.call<MovieAccountsState>('accounts.plugins_set', { plugins }, 6000),
    saveLocalFolders: (folders: readonly string[]) =>
      rpc.call<MovieAccountsState>('accounts.folders_set', { folders }, 6000),
    loadNativePlayer: async (url: string, startSec: number, subtitleUrl?: string) => {
      await rpc.call(
        'player.load',
        { url, startSec, ...(subtitleUrl ? { subtitleUrl } : {}) },
        10_000,
      );
    },
    controlNativePlayer: async (action: string, value?: unknown) => {
      await rpc.call('player.command', { action, value: value ?? null }, 5000);
    },
    heartbeat: async () => {
      await rpc.call('providers.heartbeat', {}, 5000).catch(() => undefined);
    },
    reportPlaybackMetrics: async (metrics) => {
      await rpc.call('providers.report_playback', { ...metrics }, 4000).catch(() => undefined);
    },
    listDownloads: async () => {
      const res = await rpc.call<{ readonly downloads: readonly MovieDownloadEntry[] }>('downloads.list', {}, 6000);
      return res.downloads;
    },
    startDownload: async (req) => {
      const res = await rpc.call<{ readonly download: MovieDownloadEntry }>('downloads.start', { ...req }, 10_000);
      return res.download;
    },
    removeDownload: async (id) => {
      await rpc.call('downloads.remove', { id }, 8000);
    },
  };
}
