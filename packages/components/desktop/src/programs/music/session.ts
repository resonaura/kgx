/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import { extractArtworkPalette } from './palette.js';
import { EMPTY_CATALOG, EMPTY_LYRICS, initialMusicState, loadSavedEq } from './session-state.js';
import {
  EQ_PRESETS,
  type EqConfig,
  type EqPresetId,
  type MusicBackend,
  type MusicHost,
  type MusicNavSection,
  type MusicState,
  type MusicTrack,
  type RadioStation,
  type RepeatMode,
} from './types.js';

export class MusicSession {
  readonly state;
  readonly host: MusicHost;
  readonly backend: MusicBackend;
  private unsubBackend: (() => void) | null = null;
  private unbindNowPlaying: (() => void) | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(backend: MusicBackend, host: MusicHost = {}) {
    this.backend = backend;
    this.host = host;
    const eq = loadSavedEq(host);
    this.state = createValue<MusicState>(initialMusicState(eq));

    this.unsubBackend = backend.subscribe((ev) => {
      if (ev.kind === 'fft' && ev.fft) {
        this.state.set((prev) => ({ ...prev, fft: ev.fft! }));
        return;
      }
      if (ev.kind === 'position') {
        this.state.set((prev) => ({
          ...prev,
          ...(ev.positionMs !== undefined ? { positionMs: ev.positionMs } : {}),
          ...(ev.durationMs !== undefined && ev.durationMs > 0
            ? { durationMs: ev.durationMs }
            : {}),
        }));
        return;
      }
      if (ev.kind === 'spotify' && ev.spotify) {
        this.state.set((prev) => ({ ...prev, spotify: ev.spotify! }));
        return;
      }
      if (ev.kind === 'error' && ev.message) {
        this.state.set((prev) => ({ ...prev, error: ev.message! }));
        return;
      }
      if (ev.kind === 'library') {
        void this.refresh();
        return;
      }
      if (ev.kind === 'playback') {
        const beforeTrack = this.state.state().currentTrack?.id;
        this.state.set((prev) => ({
          ...prev,
          ...(ev.playing !== undefined ? { playing: ev.playing } : {}),
          ...(ev.buffering !== undefined ? { buffering: ev.buffering } : {}),
          ...(ev.positionMs !== undefined ? { positionMs: ev.positionMs } : {}),
          ...(ev.durationMs !== undefined && ev.durationMs > 0
            ? { durationMs: ev.durationMs }
            : {}),
          ...(ev.volume !== undefined ? { volume: ev.volume } : {}),
          ...(ev.muted !== undefined ? { muted: ev.muted } : {}),
          ...(ev.currentTrack !== undefined ? { currentTrack: ev.currentTrack } : {}),
          ...(ev.queue !== undefined ? { queue: ev.queue } : {}),
          ...(ev.queueIndex !== undefined ? { queueIndex: ev.queueIndex } : {}),
          ...(ev.eq !== undefined ? { eq: ev.eq } : {}),
          ...(ev.sinkBackend !== undefined ? { sinkBackend: ev.sinkBackend } : {}),
          ...(ev.outputSampleRateHz !== undefined
            ? { outputSampleRateHz: ev.outputSampleRateHz }
            : {}),
        }));
        const nextTrack = this.state.state().currentTrack;
        if (nextTrack && nextTrack.id !== beforeTrack) {
          void this.syncTrackExtras(nextTrack);
        }
        this.publishNowPlaying();
      }
    });

    if (host.nowPlaying) {
      this.unbindNowPlaying = host.nowPlaying.bindControls({
        toggle: () => void this.togglePlayPause(),
        next: () => void this.next(),
        previous: () => void this.previous(),
      });
    }
  }

  async start(): Promise<void> {
    await this.refresh();
    void this.loadRadio();
  }

  async refresh(): Promise<void> {
    this.state.set((prev) => ({ ...prev, loading: true }));
    try {
      const data = await this.backend.loadHome();
      this.state.set((prev) => ({
        ...prev,
        loading: false,
        catalog: data.catalog,
        providers: data.providers,
        spotify: data.spotify,
        rsnraLive: data.rsnraLive,
        rsnraSignedIn: data.rsnraSignedIn,
        ...(data.rsnraUserLabel ? { rsnraUserLabel: data.rsnraUserLabel } : {}),
      }));
    } catch (err) {
      this.state.set((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : String(err),
      }));
    }
  }

  setSection(section: MusicNavSection): void {
    this.state.set((prev) => ({ ...prev, section }));
    if (section === 'radio' && this.state.state().radioStations.length === 0) {
      void this.loadRadio();
    }
  }

  setSearch(query: string): void {
    this.state.set((prev) => ({
      ...prev,
      searchQuery: query,
      section: query.trim() ? 'search' : prev.section === 'search' ? 'home' : prev.section,
      searching: Boolean(query.trim()),
    }));
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (!query.trim()) {
      this.state.set((prev) => ({ ...prev, searching: false, searchResults: EMPTY_CATALOG }));
      return;
    }
    this.searchTimer = setTimeout(() => {
      void this.backend
        .search(query.trim())
        .then((results) =>
          this.state.set((prev) => ({ ...prev, searching: false, searchResults: results })),
        )
        .catch(() => this.state.set((prev) => ({ ...prev, searching: false })));
    }, 220);
  }

  async openArtist(slugOrId: string): Promise<void> {
    this.state.set((prev) => ({ ...prev, section: `artist:${slugOrId}`, loading: true }));
    const detail = await this.backend.loadArtist(slugOrId).catch(() => null);
    this.state.set((prev) => ({
      ...prev,
      loading: false,
      ...(detail ? { selectedArtist: detail } : {}),
    }));
  }

  async openAlbum(idOrSlug: string): Promise<void> {
    this.state.set((prev) => ({ ...prev, section: `album:${idOrSlug}`, loading: true }));
    const album = await this.backend.loadAlbum(idOrSlug).catch(() => null);
    this.state.set((prev) => ({
      ...prev,
      loading: false,
      ...(album ? { selectedAlbum: album } : {}),
    }));
  }

  async loadRadio(tag?: string, query?: string): Promise<void> {
    this.state.set((prev) => ({ ...prev, radioTag: tag ?? '' }));
    const stations = await this.backend.browseRadio(tag, query).catch(() => []);
    this.state.set((prev) => ({ ...prev, radioStations: stations }));
  }

  async playTrack(
    track: MusicTrack,
    list?: readonly MusicTrack[],
    options: { readonly wave?: boolean } = {},
  ): Promise<void> {
    const queue = list && list.length > 0 ? list : [track];
    const index = Math.max(
      0,
      queue.findIndex((t) => t.id === track.id),
    );
    const prevTrack = this.state.state().currentTrack;
    this.state.set((prev) => ({
      ...prev,
      currentTrack: track,
      queue,
      queueIndex: index,
      playing: true,
      buffering: true,
      positionMs: 0,
      durationMs: track.durationMs,
      waveMode: options.wave ?? false,
      history: prevTrack
        ? [prevTrack, ...prev.history.filter((h) => h.id !== prevTrack.id)].slice(0, 30)
        : prev.history,
    }));
    this.publishNowPlaying();
    void this.syncTrackExtras(track);
    await this.backend.play(track, queue, index);
    this.state.set((prev) => ({ ...prev, buffering: false }));
  }

  async playRadioStation(station: RadioStation): Promise<void> {
    const track: MusicTrack = {
      id: station.id,
      source: 'radio',
      sourceId: station.id,
      title: station.name,
      artist: station.country || 'Live Radio',
      album: station.tags.slice(0, 2).join(' · ') || 'Internet Radio',
      trackNumber: 1,
      discNumber: 1,
      durationMs: 0,
      ...(station.artworkUrl ? { artworkUrl: station.artworkUrl } : {}),
      streamUrl: station.streamUrl,
      qualityBadge: `${station.codec} ${station.bitrateKbps} kbps`,
      bitrateKbps: station.bitrateKbps,
      liked: false,
      downloaded: false,
      lyricsOffsetMs: 0,
    };
    await this.playTrack(track, [track]);
  }

  async startMyWave(): Promise<void> {
    const cur = this.state.state().currentTrack;
    const next = await this.backend.nextWaveTrack(cur?.rsnraTrackId, 'completed');
    if (next) {
      await this.playTrack(next, [next], { wave: true });
    }
  }

  async togglePlayPause(): Promise<void> {
    const st = this.state.state();
    if (!st.currentTrack && st.catalog.tracks.length > 0) {
      await this.playTrack(st.catalog.tracks[0]!, st.catalog.tracks);
      return;
    }
    await this.backend.togglePlayPause();
    this.publishNowPlaying();
  }

  async next(): Promise<void> {
    const st = this.state.state();
    if (st.waveMode) {
      const next = await this.backend.nextWaveTrack(st.currentTrack?.rsnraTrackId, 'skipped');
      if (next) {
        await this.playTrack(next, [...st.queue, next], { wave: true });
        return;
      }
    }
    await this.backend.next();
  }

  async previous(): Promise<void> {
    if (this.state.state().positionMs > 4000) {
      await this.seek(0);
      return;
    }
    await this.backend.previous();
  }

  async seek(positionMs: number): Promise<void> {
    this.state.set((prev) => ({ ...prev, positionMs }));
    await this.backend.seek(positionMs);
  }

  async setVolume(volume: number, muted?: boolean): Promise<void> {
    const clamped = Math.max(0, Math.min(1, volume));
    const nextMuted = muted ?? (clamped === 0 ? true : false);
    this.state.set((prev) => ({ ...prev, volume: clamped, muted: nextMuted }));
    await this.backend.setVolume(clamped, nextMuted);
  }

  toggleMute(): void {
    const st = this.state.state();
    void this.setVolume(st.volume, !st.muted);
  }

  toggleShuffle(): void {
    const next = !this.state.state().shuffle;
    this.state.set((prev) => ({ ...prev, shuffle: next }));
    void this.backend.setModes(next, this.state.state().repeat);
  }

  cycleRepeat(): void {
    const cur = this.state.state().repeat;
    const next: RepeatMode = cur === 'off' ? 'all' : cur === 'all' ? 'one' : 'off';
    this.state.set((prev) => ({ ...prev, repeat: next }));
    void this.backend.setModes(this.state.state().shuffle, next);
  }

  enqueueNext(track: MusicTrack): void {
    this.state.set((prev) => {
      const next = [...prev.queue];
      next.splice(prev.queueIndex + 1, 0, track);
      return { ...prev, queue: next, notice: `Added "${track.title}" to Up Next` };
    });
  }

  clearQueue(): void {
    this.state.set((prev) => ({
      ...prev,
      queue: prev.currentTrack ? [prev.currentTrack] : [],
      queueIndex: 0,
    }));
  }

  setLyricsMode(mode: 'off' | 'split' | 'full'): void {
    this.state.set((prev) => ({ ...prev, lyricsMode: mode }));
  }

  toggleLyrics(): void {
    const cur = this.state.state().lyricsMode;
    this.setLyricsMode(cur === 'off' ? 'split' : cur === 'split' ? 'full' : 'off');
  }

  toggleQueue(): void {
    this.state.set((prev) => ({ ...prev, queueOpen: !prev.queueOpen }));
  }

  setEqOpen(open: boolean): void {
    this.state.set((prev) => ({ ...prev, eqOpen: open }));
  }

  setAccountsOpen(open: boolean): void {
    this.state.set((prev) => ({ ...prev, accountsOpen: open }));
  }

  toggleMiniPlayer(): void {
    this.state.set((prev) => ({ ...prev, miniPlayer: !prev.miniPlayer }));
  }

  applyEqPreset(preset: Exclude<EqPresetId, 'custom'>): void {
    const next: EqConfig = {
      ...this.state.state().eq,
      enabled: preset !== 'flat',
      preset,
      gainsDb: EQ_PRESETS[preset],
    };
    this.updateEq(next);
  }

  setEqBand(index: number, gainDb: number): void {
    const g = this.state.state().eq.gainsDb;
    const clamped = Math.max(-12, Math.min(12, Math.round(gainDb * 2) / 2));
    const next: EqConfig['gainsDb'] = [
      index === 0 ? clamped : g[0],
      index === 1 ? clamped : g[1],
      index === 2 ? clamped : g[2],
      index === 3 ? clamped : g[3],
      index === 4 ? clamped : g[4],
      index === 5 ? clamped : g[5],
      index === 6 ? clamped : g[6],
      index === 7 ? clamped : g[7],
      index === 8 ? clamped : g[8],
      index === 9 ? clamped : g[9],
    ];
    this.updateEq({ ...this.state.state().eq, enabled: true, preset: 'custom', gainsDb: next });
  }

  updateEq(eq: EqConfig): void {
    this.state.set((prev) => ({ ...prev, eq }));
    this.host.store?.save(JSON.stringify({ eq }));
    void this.backend.setEq(eq);
  }

  async toggleLike(track: MusicTrack): Promise<void> {
    const liked = await this.backend.toggleLike(track).catch(() => !track.liked);
    const patch = (t: MusicTrack): MusicTrack => (t.id === track.id ? { ...t, liked } : t);
    this.state.set((prev) => ({
      ...prev,
      currentTrack: prev.currentTrack ? patch(prev.currentTrack) : null,
      queue: prev.queue.map(patch),
      catalog: { ...prev.catalog, tracks: prev.catalog.tracks.map(patch) },
      searchResults: { ...prev.searchResults, tracks: prev.searchResults.tracks.map(patch) },
    }));
  }

  async downloadTrack(track: MusicTrack): Promise<void> {
    const ok = await this.backend.downloadTrack(track).catch(() => false);
    if (!ok) return;
    const patch = (t: MusicTrack): MusicTrack =>
      t.id === track.id ? { ...t, downloaded: true } : t;
    this.state.set((prev) => ({
      ...prev,
      notice: `Downloaded "${track.title}" for offline playback`,
      currentTrack: prev.currentTrack ? patch(prev.currentTrack) : null,
      catalog: { ...prev.catalog, tracks: prev.catalog.tracks.map(patch) },
    }));
  }

  async createPlaylist(name: string): Promise<void> {
    const clean = name.trim();
    if (!clean) return;
    const pl = await this.backend.createPlaylist(clean);
    this.state.set((prev) => ({
      ...prev,
      catalog: { ...prev.catalog, playlists: [pl, ...prev.catalog.playlists] },
      section: `playlist:${pl.id}`,
    }));
  }

  async addToPlaylist(playlistId: string, track: MusicTrack): Promise<void> {
    await this.backend.addToPlaylist(playlistId, track);
    this.state.set((prev) => ({
      ...prev,
      notice: `Added "${track.title}" to playlist`,
      catalog: {
        ...prev.catalog,
        playlists: prev.catalog.playlists.map((p) =>
          p.id === playlistId
            ? { ...p, tracks: [...p.tracks, track], trackCount: p.tracks.length + 1 }
            : p,
        ),
      },
    }));
  }

  openExternal(url: string): void {
    if (this.host.openLink) this.host.openLink(url);
    else if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
  }

  private async syncTrackExtras(track: MusicTrack): Promise<void> {
    this.state.set((prev) => ({ ...prev, lyricsLoading: true }));
    const [palette, lyrics] = await Promise.all([
      extractArtworkPalette(track.artworkUrl, `${track.artist}:${track.album}:${track.title}`),
      this.backend.getLyrics(track).catch(() => EMPTY_LYRICS),
    ]);
    if (this.state.state().currentTrack?.id !== track.id) return;
    this.state.set((prev) => ({ ...prev, palette, lyrics, lyricsLoading: false }));
  }

  private publishNowPlaying(): void {
    const st = this.state.state();
    if (!this.host.nowPlaying || !st.currentTrack) return;
    this.host.nowPlaying.publish({
      playing: st.playing,
      title: st.currentTrack.title,
      artist: st.currentTrack.artist,
      ...(st.currentTrack.album ? { album: st.currentTrack.album } : {}),
      ...(st.currentTrack.artworkUrl ? { artworkUrl: st.currentTrack.artworkUrl } : {}),
      source: st.currentTrack.source,
      appId: 'music',
    });
  }

  dispose(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.unsubBackend?.();
    this.unbindNowPlaying?.();
    this.backend.dispose();
  }
}
