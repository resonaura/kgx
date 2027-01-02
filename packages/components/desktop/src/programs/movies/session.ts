/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DEFAULT_SUBTITLE_STYLE } from '@kgx/shell';
import { buildTrailersForItem } from './cinemeta.js';
import { matchingAudioId, matchingSubtitleId, mergeSourcePlaceholders, pickResolvedSource } from './source-card.js';
import { DEFAULT_CINEMA_PREFERENCES, type CinemaPreferences, type MovieItem, type MovieProvider, type MovieSourceOption, type MoviesPlaybackState, type MoviesSession, type MoviesState } from './types.js';

export type { MoviesSession, MoviesState } from './types.js';

const PREFS_KEY = 'kgx.cinema.prefs.v1';
function loadPrefs(): CinemaPreferences {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PREFS_KEY) : null;
    if (!raw) return DEFAULT_CINEMA_PREFERENCES;
    return { ...DEFAULT_CINEMA_PREFERENCES, ...(JSON.parse(raw) as Partial<CinemaPreferences>) };
  } catch { return DEFAULT_CINEMA_PREFERENCES; }
}
function savePrefs(prefs: CinemaPreferences): void {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
}
function effectiveLang(langs: readonly string[]): string {
  if (langs.length > 0 && langs[0]) return langs[0];
  const nav = typeof navigator !== 'undefined' ? navigator.language?.slice(0, 2).toLowerCase() : 'en';
  return nav === 'ru' || nav === 'uk' ? nav : 'en';
}

const INITIAL_STATE: MoviesState = {
  tab: 'home', loading: true, error: null,
  home: { continueWatching: [], rows: [], items: [] },
  library: [], discover: [], discoverGenre: 'All', searchQuery: '', searchResults: [],
  filter: { genre: 'All', year: 'All', source: 'all', unwatchedOnly: false, fourKOnly: false },
  selectedDetail: null, detailSources: [], detailLoadingSources: false, startingPlayback: false, selectedSeason: 1,
  accounts: { jellyfinConnected: false, cubConnected: false, lampaPlugins: [], localFolders: [] },
  downloads: [],
  accountsOpen: false, settingsOpen: false, preferences: DEFAULT_CINEMA_PREFERENCES,
  playback: null, activeTrailer: null, likedIds: [], dislikedIds: [],
};

export function createMoviesSession(provider: MovieProvider): MoviesSession {
  const listeners = new Set<() => void>();
  let progressFlushAt = 0;
  let timeEmitAt = 0;
  let lastEmittedTime = -1;
  let state: MoviesState = { ...INITIAL_STATE, preferences: loadPrefs() };
  const emit = (): void => { for (const fn of listeners) fn(); };
  const patch = (next: Partial<MoviesState>): void => { state = { ...state, ...next }; emit(); };
  const patchPlayback = (next: Partial<MoviesPlaybackState>): void => {
    if (!state.playback) return;
    state = { ...state, playback: { ...state.playback, ...next } };
    emit();
  };

  let generation = 0;
  const refresh = async (): Promise<void> => {
    const request = ++generation;
    patch({ loading: true, error: null });
    try {
      const [home, library, discover, accounts, downloads] = await Promise.all([
        provider.loadHome(),
        provider.loadLibrary(),
        provider.loadDiscover('all', state.discoverGenre === 'All' ? undefined : state.discoverGenre),
        provider.getAccounts(),
        provider.listDownloads ? provider.listDownloads().catch(() => state.downloads) : Promise.resolve(state.downloads),
      ]);
      if (generation !== request) return;
      const updatedDetail = state.selectedDetail
        ? (home.items.find((i) => i.imdbId === state.selectedDetail?.imdbId) ??
          state.selectedDetail)
        : null;
      patch({ loading: false, home, library, discover, accounts, downloads, selectedDetail: updatedDetail });
      if (updatedDetail && state.detailSources.length === 0 && !state.detailLoadingSources) {
        void openDetail(updatedDetail);
      }
    } catch (err) {
      if (request !== generation) return;
      patch({ loading: false, error: err instanceof Error ? err.message : String(err) });
    }
  };

  const refreshAccount = async (service:'cub'|'jellyfin'):Promise<void> => {
    ++generation;
    patch({accounts:await provider.getAccounts(),loading:false});
    if(service==='cub'&&provider.syncCub){
      const result=await provider.syncCub();
      patch({accounts:result.accounts});
      if(!result.pluginsOk)throw new Error('CUB connected. Extension sync failed. Try again.');
    }
    void refresh();
  };

  const flushProgress = (force = false): void => {
    const pb = state.playback;
    if (!pb || pb.duration <= 0) return;
    const now = Date.now();
    if (!force && now - progressFlushAt < 8000) return;
    progressFlushAt = now;
    const src = pb.sources.find((s) => s.id === pb.activeSourceId);
    void provider
      .updateProgress({
        imdbId: pb.item.imdbId,
        season: pb.season ?? 0,
        episode: pb.episode ?? 0,
        positionSec: pb.time,
        durationSec: pb.duration,
        completionRatio: Math.max(0, Math.min(1, pb.time / pb.duration)),
        lastSource: src?.provider ?? 'direct',
        selectedAudioLang: src?.audioTracks.find((a) => a.id === pb.activeAudioId)?.language,
        selectedSubtitleLang: src?.subtitleTracks.find((s) => s.id === pb.activeSubtitleId)
          ?.language,
        updatedAtMs: now,
      })
      .catch(() => undefined);
  };

  let detailRequest = 0;
  let playbackRequest = 0;
  let switchRequest = 0;
  const failedSources = new Set<string>();
  const srcFailKey = (s: MovieSourceOption): string => `${s.provider}:${(s.server ?? s.id).toLowerCase()}`;
  let detailResolve: { readonly key: string; readonly promise: Promise<readonly MovieSourceOption[]> } | null = null;
  const resolveKey = (imdbId: string, season?: number, episode?: number): string =>
    `${imdbId}:${season ?? 0}:${episode ?? 0}`;
  const reResolvePlayback = (
    override: { readonly preferredLampaSource?: string; readonly preferredLampaVoice?: string },
    preferredQuality?: string,
    preferredVoice?: string,
  ): void => {
    const pb = state.playback;
    if (!pb) return;
    const req = ++switchRequest;
    void provider
      .resolveSources({ ...pb.item, ...override }, pb.season, pb.episode)
      .then((resolved) => {
        const cur = state.playback;
        if (req !== switchRequest || !cur || resolved.length === 0) return;
        const picked = pickResolvedSource(resolved, preferredQuality);
        if (!picked) return;
        const merged = mergeSourcePlaceholders(resolved, cur.sources);
        const nextSubId =
          cur.activeSubtitleId && picked.subtitleTracks.some((s) => s.id === cur.activeSubtitleId)
            ? cur.activeSubtitleId
            : matchingSubtitleId(picked, state.preferences.subtitleLangs, state.preferences.subtitleMode);
        patchPlayback({
          sources: merged,
          activeSourceId: picked.id,
          activeAudioId: matchingAudioId(picked, preferredVoice, state.preferences.audioLangs),
          activeSubtitleId: nextSubId,
        });
        const subUrl = picked.subtitleTracks.find((s) => s.id === nextSubId)?.url;
        void provider.loadNativePlayer?.(picked.url, cur.time, subUrl).catch(() => undefined);
        flushProgress(true);
      })
      .catch((error: unknown) => {
        patch({ error: error instanceof Error ? error.message : String(error) });
      });
  };
  const openDetail = async (item: MovieItem): Promise<void> => {
    const request = ++detailRequest;
    const firstSeason = item.seasons?.[0]?.season ?? 1;
    detailResolve = null;
    patch({ selectedDetail: item, detailSources: [], detailLoadingSources: true, error: null, selectedSeason: firstSeason });
    void provider.recordSignal({ imdbId: item.imdbId, eventType: 'detail_dwell', value: 18 });
    try {
      const full = await provider.loadDetail(item.imdbId, item.kind, effectiveLang(state.preferences.artworkLangs)).catch(() => item);
      if (request !== detailRequest) return;
      const enriched: MovieItem = { ...item, ...full };
      const season = full.seasons?.[0]?.season ?? firstSeason;
      patch({ selectedDetail: enriched, selectedSeason: season });
      const s = enriched.kind === 'series' ? season : undefined;
      const e = enriched.kind === 'series' ? 1 : undefined;
      const key = resolveKey(enriched.imdbId, s, e);
      const promise = provider.resolveSources(enriched, s, e);
      detailResolve = { key, promise };
      const result = await promise.then(
        (sources) => ({ sources, error: null as string | null }),
        (error: unknown) => ({ sources: [] as readonly MovieSourceOption[], error: error instanceof Error ? error.message : String(error) }),
      );
      if (detailResolve?.promise === promise) detailResolve = null;
      if (request !== detailRequest) return;
      patch({ detailSources: result.sources, error: result.error, detailLoadingSources: false });
    } catch (error) {
      if (request === detailRequest) {
        patch({ detailLoadingSources: false, error: error instanceof Error ? error.message : String(error) });
      }
    }
  };

  const startPlayback = async (
    item: MovieItem,
    options?: {
      readonly sourceId?: string; readonly season?: number; readonly episode?: number;
      readonly episodeTitle?: string; readonly startSec?: number;
    },
  ): Promise<void> => {
    const req = ++playbackRequest;
    failedSources.clear();
    patch({ startingPlayback: true, error: null });
    let baseItem = state.selectedDetail?.imdbId === item.imdbId ? { ...item, ...state.selectedDetail } : item;
    if (baseItem.tmdbId === undefined && baseItem.seasons === undefined) {
      const full = await provider.loadDetail(baseItem.imdbId, baseItem.kind, effectiveLang(state.preferences.artworkLangs)).catch(() => baseItem);
      if (req !== playbackRequest) return;
      baseItem = { ...baseItem, ...full };
    }
    const progSeason = baseItem.progress?.season && baseItem.progress.season > 0 ? baseItem.progress.season : undefined;
    const progEp = baseItem.progress?.episode && baseItem.progress.episode > 0 ? baseItem.progress.episode : undefined;
    const season = options?.season ?? (baseItem.kind === 'series' ? (progSeason ?? baseItem.seasons?.[0]?.season ?? state.selectedSeason) : undefined);
    const episode = options?.episode ?? (baseItem.kind === 'series' ? (progEp ?? 1) : undefined);
    const key = resolveKey(baseItem.imdbId, season, episode);
    let sources: readonly MovieSourceOption[];
    try {
      if (state.selectedDetail?.imdbId === baseItem.imdbId && state.detailSources.length > 0 && !options?.episode) {
        sources = state.detailSources;
      } else if (detailResolve?.key === key) {
        sources = await detailResolve.promise;
      } else {
        sources = await provider.resolveSources(baseItem, season, episode);
      }
    } catch (error) {
      if (req === playbackRequest) patch({ startingPlayback: false, error: error instanceof Error ? error.message : String(error) });
      return;
    }
    if (req !== playbackRequest) return;
    let chosen = (options?.sourceId ? sources.find((s) => s.id === options.sourceId) : undefined) ?? pickResolvedSource(sources) ?? sources[0];
    if (chosen && !chosen.url && chosen.server) {
      try {
        const resolved = await provider.resolveSources({ ...baseItem, preferredLampaSource: chosen.server }, season, episode);
        if (req !== playbackRequest) return;
        sources = mergeSourcePlaceholders(resolved, sources);
        chosen = pickResolvedSource(resolved) ?? resolved[0];
      } catch (error) {
        if (req === playbackRequest) patch({ startingPlayback: false, error: error instanceof Error ? error.message : String(error) });
        return;
      }
    }
    if (!chosen?.url) {
      patch({ startingPlayback: false, error: 'No playable sources found.' });
      return;
    }
    const savedSec = options?.startSec ??
      (baseItem.progress && baseItem.progress.completionRatio < 0.92 ? baseItem.progress.positionSec : 0);
    const duration = baseItem.progress?.durationSec ||
      (baseItem.runtimeMin ? baseItem.runtimeMin * 60 : baseItem.kind === 'series' ? 3120 : 7200);
    const firstAudio = matchingAudioId(chosen, undefined, state.preferences.audioLangs);
    const firstSub = matchingSubtitleId(chosen, state.preferences.subtitleLangs, state.preferences.subtitleMode);

    patch({
      error: null,
      startingPlayback: false,
      detailSources: state.selectedDetail?.imdbId === baseItem.imdbId ? sources : state.detailSources,
      playback: {
        item: baseItem, season, episode, episodeTitle: options?.episodeTitle, sources,
        activeSourceId: chosen.id, activeAudioId: firstAudio, activeSubtitleId: firstSub,
        subtitleStyle: DEFAULT_SUBTITLE_STYLE, playing: true, time: savedSec, duration,
        rate: 1, volume: 0.85, muted: false, aspect: 'contain', pip: false, casting: false,
      },
    });
    if (provider.loadNativePlayer) {
      const subUrl = chosen.subtitleTracks.find((s) => s.id === firstSub)?.url;
      void provider.loadNativePlayer(chosen.url, savedSec, subUrl).catch(() => undefined);
    }
  };

  void refresh();
  void provider.heartbeat?.().catch(() => undefined);
  const heartbeatTimer = provider.heartbeat
    ? setInterval(() => void provider.heartbeat?.().catch(() => undefined), 150_000)
    : null;
  if (heartbeatTimer && typeof heartbeatTimer === 'object' && 'unref' in heartbeatTimer) {
    (heartbeatTimer as { unref?: () => void }).unref?.();
  }

  const switchSource = (sourceId: string): void => {
    const pb = state.playback;
    const nextSrc = pb?.sources.find((s) => s.id === sourceId);
    if (!pb || !nextSrc) return;
    if (!nextSrc.url && nextSrc.server) {
      const activeQuality = pb.sources.find((s) => s.id === pb.activeSourceId)?.quality;
      reResolvePlayback({ preferredLampaSource: nextSrc.server }, activeQuality);
      return;
    }
    const preservedTime = pb.time;
    const nextSubId =
      pb.activeSubtitleId && nextSrc.subtitleTracks.some((s) => s.id === pb.activeSubtitleId)
        ? pb.activeSubtitleId
        : matchingSubtitleId(nextSrc, state.preferences.subtitleLangs, state.preferences.subtitleMode);
    patchPlayback({
      activeSourceId: nextSrc.id,
      activeAudioId: matchingAudioId(nextSrc, undefined, state.preferences.audioLangs) ?? pb.activeAudioId,
      activeSubtitleId: nextSubId,
      time: preservedTime,
    });
    if (nextSrc.url && provider.loadNativePlayer) {
      const subUrl = nextSrc.subtitleTracks.find((s) => s.id === nextSubId)?.url;
      void provider.loadNativePlayer(nextSrc.url, preservedTime, subUrl).catch(() => undefined);
    }
    flushProgress(true);
  };
  const reportPlaybackMetrics: MoviesSession['reportPlaybackMetrics'] = (metrics) => {
    const pb = state.playback;
    const src = pb?.sources.find((s) => s.id === pb.activeSourceId);
    if (!pb || !src) return;
    if (provider.reportPlaybackMetrics) {
      void provider.reportPlaybackMetrics({
        ...metrics,
        provider: src.provider,
        server: src.provider === 'jellyfin' ? 'Jellyfin' : (src.server ?? src.label),
      }).catch(() => undefined);
    }
    if (!metrics.ok && failedSources.size < 4) {
      failedSources.add(srcFailKey(src));
      const next = pb.sources.find((s) => s.url && !failedSources.has(srcFailKey(s)))
        ?? pb.sources.find((s) => !s.url && s.server && !failedSources.has(srcFailKey(s)));
      if (next) switchSource(next.id);
      else patch({ playback: null, error: 'Stream unavailable on this source. Try another provider.' });
    }
  };

  return {
    pairing: provider.pairing, refreshAccount,
    get: () => state,
    subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
    setTab: (tab) => patch({ tab, selectedDetail: null }),
    setFilter: (f) => patch({ filter: { ...state.filter, ...f } }),
    setDiscoverGenre: (genre) => {
      patch({ discoverGenre: genre });
      void provider.loadDiscover('all', genre === 'All' ? undefined : genre).then((discover) => patch({ discover })).catch(() => undefined);
    },
    setSearchQuery: (query) => {
      patch({ searchQuery: query });
      if (!query.trim()) { patch({ searchResults: [] }); return; }
      void provider.search(query.trim()).then((searchResults) => { if (state.searchQuery === query) patch({ searchResults }); }).catch(() => undefined);
    },
    setRegion: async (regionCode) => {
      if (!provider.setRegion) return;
      patch({ loading: true });
      await provider.setRegion(regionCode);
      try { patch({ loading: false, home: await provider.loadHome() }); }
      catch (err) { patch({ loading: false, error: err instanceof Error ? err.message : String(err) }); }
    },
    refresh, openDetail,
    closeDetail: () => { ++detailRequest; ++playbackRequest; detailResolve = null; patch({ selectedDetail: null, detailSources: [], detailLoadingSources: false, startingPlayback: false, error: null }); },
    selectSeason: (season) => {
      if (!state.selectedDetail) return;
      const item = state.selectedDetail;
      const request = ++detailRequest;
      patch({ selectedSeason: season, detailSources: [], detailLoadingSources: true, error: null });
      void provider.resolveSources(item, season, 1).then(
        (detailSources) => { if (request === detailRequest) patch({ detailSources, detailLoadingSources: false }); },
        (error: unknown) => { if (request === detailRequest) patch({ detailLoadingSources: false, error: error instanceof Error ? error.message : String(error) }); },
      );
    },
    toggleWatchlist: async (imdbId) => {
      const inWatchlist = await provider.toggleWatchlist(imdbId);
      const upd = (list: readonly MovieItem[]) => list.map((it) => (it.imdbId === imdbId ? { ...it, inWatchlist } : it));
      const hero = state.home.hero?.imdbId === imdbId ? { ...state.home.hero, inWatchlist } : state.home.hero;
      patch({
        library: upd(state.library), discover: upd(state.discover), searchResults: upd(state.searchResults),
        selectedDetail: state.selectedDetail?.imdbId === imdbId ? { ...state.selectedDetail, inWatchlist } : state.selectedDetail,
        home: { ...state.home, hero, items: upd(state.home.items), rows: state.home.rows.map((r) => ({ ...r, items: upd(r.items) })) },
      });
    },
    rateItem: async (imdbId, kind) => {
      const liked = new Set(state.likedIds);
      const disliked = new Set(state.dislikedIds);
      if (kind === 'like') { liked.add(imdbId); disliked.delete(imdbId); } else { disliked.add(imdbId); liked.delete(imdbId); }
      patch({ likedIds: [...liked], dislikedIds: [...disliked] });
      await provider.recordSignal({ imdbId, eventType: kind, value: 1, createdAtMs: Date.now() });
      patch({ home: await provider.loadHome() });
    },
    startPlayback,
    openTrailer: async (item, trailerId) => {
      let resolved = item;
      if (!resolved.trailers?.length && !resolved.trailerUrl && !resolved.previewVideoUrl) {
        resolved = await provider.loadDetail(item.imdbId, item.kind).catch(() => item);
      }
      const list = buildTrailersForItem(resolved);
      if (list.length === 0) return;
      const chosen = list.find((t) => t.id === trailerId) ?? list[0]!;
      void provider.recordSignal({ imdbId: resolved.imdbId, eventType: 'trailer_watch', value: 1 });
      patch({ activeTrailer: { item: resolved, trailers: list, activeTrailerId: chosen.id } });
    },
    selectTrailer: (trailerId) => {
      if (!state.activeTrailer || !state.activeTrailer.trailers.some((t) => t.id === trailerId)) return;
      patch({ activeTrailer: { ...state.activeTrailer, activeTrailerId: trailerId } });
    },
    closeTrailer: () => patch({ activeTrailer: null }),
    closePlayback: () => { flushProgress(true); void provider.controlNativePlayer?.('stop').catch(() => undefined); patch({ playback: null }); void refresh(); },
    togglePlayPause: () => { if (!state.playback) return; const playing = !state.playback.playing; patchPlayback({ playing }); void provider.controlNativePlayer?.(playing ? 'play' : 'pause').catch(() => undefined); },
    seekPlayback: (sec) => { if (!state.playback) return; const clamped = Math.max(0, Math.min(state.playback.duration, sec)); patchPlayback({ time: clamped }); void provider.controlNativePlayer?.('seek', clamped).catch(() => undefined); flushProgress(false); },
    updatePlaybackTime: (sec) => {
      if (!state.playback) return;
      const clamped = Math.max(0, Math.min(state.playback.duration, sec));
      state = { ...state, playback: { ...state.playback, time: clamped } };
      const now = Date.now();
      if (now - timeEmitAt >= 250 || Math.abs(clamped - lastEmittedTime) >= 1) {
        timeEmitAt = now;
        lastEmittedTime = clamped;
        emit();
      }
      flushProgress(false);
    },
    setVolume: (volume) => {
      patchPlayback({ volume, muted: false });
      void provider.controlNativePlayer?.('volume', volume).catch(() => undefined);
    },
    toggleMute: () => { if (!state.playback) return; const muted = !state.playback.muted; patchPlayback({ muted }); void provider.controlNativePlayer?.('mute', muted).catch(() => undefined); },
    setRate: (rate) => { patchPlayback({ rate }); void provider.controlNativePlayer?.('rate', rate).catch(() => undefined); },
    setAspect: (aspect) => patchPlayback({ aspect }),
    switchSource,
    selectAudioTrack: (audioId) => {
      const pb = state.playback;
      patchPlayback({ activeAudioId: audioId });
      const activeSrc = pb?.sources.find((s) => s.id === pb.activeSourceId);
      const track = activeSrc?.audioTracks.find((a) => a.id === audioId);
      if (pb && track?.streamUrl && provider.loadNativePlayer) {
        const subUrl = activeSrc?.subtitleTracks.find((s) => s.id === pb.activeSubtitleId)?.url;
        void provider.loadNativePlayer(track.streamUrl, pb.time, subUrl).catch(() => undefined);
        return;
      }
      if (
        pb &&
        activeSrc?.provider === 'lampa' &&
        track &&
        track.label.trim().toLowerCase() !== activeSrc.label.trim().toLowerCase()
      ) {
        reResolvePlayback(
          { preferredLampaSource: activeSrc.server, preferredLampaVoice: track.label },
          activeSrc.quality,
          track.label,
        );
        return;
      }
      void provider.controlNativePlayer?.('audio_track', audioId).catch(() => undefined);
    },
    selectSubtitleTrack: (subtitleId) => {
      const pb = state.playback;
      patchPlayback({ activeSubtitleId: subtitleId });
      const sub = pb?.sources.find((s) => s.id === pb.activeSourceId)?.subtitleTracks.find((s) => s.id === subtitleId);
      void provider.controlNativePlayer?.('subtitle_track', sub?.url ?? subtitleId).catch(() => undefined);
    },
    setSubtitleStyle: (subtitleStyle) => {
      patchPlayback({ subtitleStyle });
      void provider.controlNativePlayer?.('subtitle_delay', subtitleStyle.offsetSec).catch(() => undefined);
      void provider.controlNativePlayer?.('subtitle_scale', subtitleStyle.fontSize / 18).catch(() => undefined);
    },
    togglePip: () => state.playback && patchPlayback({ pip: !state.playback.pip }),
    toggleCasting: () => state.playback && patchPlayback({ casting: !state.playback.casting }),
    setAccountsOpen: (accountsOpen) => patch({ accountsOpen }),
    setSettingsOpen: (settingsOpen) => patch({ settingsOpen }),
    setPreferences: (next) => {
      const prevLangs = state.preferences.artworkLangs.join(',');
      const preferences: CinemaPreferences = { ...state.preferences, ...next };
      savePrefs(preferences);
      patch({ preferences });
      if (next.artworkLangs && next.artworkLangs.join(',') !== prevLangs && state.selectedDetail) {
        void openDetail(state.selectedDetail);
      }
      if (next.regionCode && provider.setRegion) {
        void provider.setRegion(next.regionCode).then(() => refresh()).catch(() => undefined);
      }
    },
    resolveSourcesForOption: (item, override, season, episode) => provider.resolveSources({ ...item, ...override }, season, episode),
    startDownload: async (item, source, season, episode, options) => {
      if (!provider.startDownload) { patch({ error: 'Offline downloads require YuzuOS Desktop.' }); return; }
      let chosen = source ?? state.detailSources.find((s) => s.url && /^https?:/i.test(s.url));
      const wantVoice = options?.voice?.trim();
      if (chosen?.server && ((!chosen.url) || (chosen.provider === 'lampa' && wantVoice && wantVoice.toLowerCase() !== chosen.label.trim().toLowerCase()))) {
        const resolved = await provider.resolveSources({ ...item, preferredLampaSource: chosen.server, ...(wantVoice ? { preferredLampaVoice: wantVoice } : {}) }, season, episode).catch(() => [] as readonly MovieSourceOption[]);
        chosen = pickResolvedSource(resolved, options?.quality) ?? chosen;
      }
      if (!chosen?.url || !/^https?:/i.test(chosen.url)) { patch({ error: 'Resolve a playable source first to download.' }); return; }
      try {
        const entry = await provider.startDownload({ imdbId: item.imdbId, url: chosen.url, title: item.title, quality: options?.quality || chosen.quality || '1080p', season, episode });
        patch({ downloads: [entry, ...state.downloads.filter((d) => d.id !== entry.id)] });
      } catch (e) { patch({ error: e instanceof Error ? e.message : String(e) }); }
    },
    removeDownload: async (id) => {
      if (!provider.removeDownload) return;
      await provider.removeDownload(id).catch(() => undefined);
      patch({ downloads: state.downloads.filter((d) => d.id !== id) });
    },
    loginJellyfin: async (serverUrl, username, password) => { patch({ accounts: await provider.loginJellyfin(serverUrl, username, password) }); void refresh(); },
    logoutJellyfin: async () => { patch({ accounts: await provider.logoutJellyfin() }); await refresh(); },
    loginCub: async (input) => {
      const res = await provider.loginCub(input);
      patch({ accounts: res.accounts });
      if (provider.syncCub) { await refreshAccount('cub'); return state.accounts.lampaPlugins.filter((p) => p.source === 'cub').length; }
      void refresh(); return res.syncedPlugins;
    },
    logoutCub: async () => { patch({ accounts: await provider.logoutCub() }); await refresh(); },
    saveLampaPlugins: async (plugins) => { patch({ accounts: await provider.saveLampaPlugins(plugins) }); },
    saveLocalFolders: async (folders) => { patch({ accounts: await provider.saveLocalFolders(folders) }); await refresh(); },
    reportPlaybackMetrics,
    dispose: () => {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      flushProgress(true); provider.dispose?.(); listeners.clear();
    },
  };
}
