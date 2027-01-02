/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { fetchSyncedLyrics, parseLrc } from './lyrics.js';
import {
  buildAlbumsFromTracks,
  buildWebProviders,
  DEMO_WORD_SYNCED_LRC,
  FALLBACK_ARTISTS,
  FALLBACK_RADIO,
  FALLBACK_TRACKS,
} from './mock-catalog.js';
import { RsnraClient } from './rsnra-client.js';
import {
  DEFAULT_EQ,
  type EqConfig,
  type LyricsDocument,
  type MusicAlbum,
  type MusicBackend,
  type MusicBackendEvent,
  type MusicCatalog,
  type MusicPlaylist,
  type MusicTrack,
  type ProviderStatus,
  type RadioStation,
  type RepeatMode,
  type SpotifyAccountState,
} from './types.js';
import { WebMusicAudioEngine } from './web-audio.js';

function hashSeed(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(31, h) + s.charCodeAt(i);
  return h;
}

/**
 * Browser Testbench dual-mode backend:
 * 1. Connects live to `rsnra.link` (`https://api.rsnra.link/v1`) and keyless Radio Browser API.
 * 2. Gracefully falls back to playable offline demo tracks, word-synced karaoke lyrics,
 *    Web Audio 10-band parametric EQ, and live FFT spectrum if CORS or offline blocks live HTTP.
 */
export class WebMusicBackend implements MusicBackend {
  readonly kind = 'web' as const;
  private readonly rsnra: RsnraClient;
  private readonly audio: WebMusicAudioEngine;
  private readonly listeners = new Set<(event: MusicBackendEvent) => void>();
  private catalog: MusicCatalog;
  private playlists: MusicPlaylist[];
  private queue: readonly MusicTrack[] = [];
  private queueIndex = 0;
  private playing = false;
  private volume = 0.85;
  private muted = false;
  private shuffle = false;
  private repeat: RepeatMode = 'off';
  private eq: EqConfig = DEFAULT_EQ;
  private rsnraLive = false;
  private spotify: SpotifyAccountState = {
    connected: false,
    zeroconfActive: false,
    deviceName: 'YuzuOS Music',
    hasByoClientId: false,
    byoAuthenticated: false,
    detail: 'Sign in with Spotify or connect from your phone',
  };

  constructor(options: { readonly rsnraApiBase?: string; readonly fetchFn?: typeof fetch } = {}) {
    let savedToken: string | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        savedToken = localStorage.getItem('yuzu.music.rsnra.jwt');
      }
    } catch {
      // Storage unavailable in restricted contexts.
    }
    this.rsnra = new RsnraClient({
      ...(options.rsnraApiBase ? { apiBase: options.rsnraApiBase } : {}),
      ...(options.fetchFn ? { fetchFn: options.fetchFn } : {}),
      ...(savedToken ? { token: savedToken } : {}),
    });
    this.playlists = [
      {
        id: 'pl-cross-source',
        source: 'local',
        name: 'Late Night Glass',
        description: 'Cross-source mix: rsnra.link + Local FLAC + OpenSubsonic',
        tracks: FALLBACK_TRACKS,
        trackCount: FALLBACK_TRACKS.length,
        editable: true,
      },
    ];
    this.catalog = {
      tracks: FALLBACK_TRACKS,
      albums: buildAlbumsFromTracks(FALLBACK_TRACKS),
      artists: FALLBACK_ARTISTS,
      playlists: this.playlists,
    };
    this.audio = new WebMusicAudioEngine(this.eq, {
      onTimeUpdate: (positionMs, durationMs) => {
        this.emit({ kind: 'position', positionMs, durationMs });
      },
      onEnded: () => {
        void this.next();
      },
      onFft: (fft) => {
        this.emit({ kind: 'fft', fft });
      },
      onError: (message) => {
        this.emit({ kind: 'error', message });
      },
    });
  }

  subscribe(listener: (event: MusicBackendEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(ev: MusicBackendEvent): void {
    for (const fn of this.listeners) fn(ev);
  }

  private buildProviders(): readonly ProviderStatus[] {
    const account = this.rsnra.user?.displayName ?? this.rsnra.user?.email;
    return buildWebProviders({
      rsnraLive: this.rsnraLive,
      ...(account ? { rsnraAccount: account } : {}),
      spotify: this.spotify,
    });
  }

  async loadHome() {
    try {
      const live = await this.rsnra.loadCatalog();
      if (live.tracks.length > 0 || live.artists.length > 0) {
        this.rsnraLive = true;
        const tracks = [...live.tracks, ...FALLBACK_TRACKS.filter((t) => t.source !== 'rsnra')];
        const albums = [
          ...live.albums,
          ...buildAlbumsFromTracks(FALLBACK_TRACKS.filter((t) => t.source !== 'rsnra')),
        ];
        const artists = [...live.artists, ...FALLBACK_ARTISTS.filter((a) => a.source !== 'rsnra')];
        const playlists = [...this.playlists, ...live.playlists];
        this.catalog = { tracks, albums, artists, playlists };
      }
    } catch {
      this.rsnraLive = false;
    }
    return {
      catalog: this.catalog,
      providers: this.buildProviders(),
      spotify: this.spotify,
      rsnraLive: this.rsnraLive,
      rsnraSignedIn: this.rsnra.signedIn,
      ...(this.rsnra.user?.displayName || this.rsnra.user?.email
        ? { rsnraUserLabel: this.rsnra.user.displayName ?? this.rsnra.user.email }
        : {}),
    };
  }

  async search(query: string): Promise<MusicCatalog> {
    const q = query.trim().toLowerCase();
    if (!q) return this.catalog;
    return {
      tracks: this.catalog.tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q),
      ),
      albums: this.catalog.albums.filter(
        (a) => a.title.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q),
      ),
      artists: this.catalog.artists.filter((a) => a.name.toLowerCase().includes(q)),
      playlists: this.catalog.playlists.filter((p) => p.name.toLowerCase().includes(q)),
    };
  }

  async loadArtist(slugOrId: string) {
    const localArtist = this.catalog.artists.find(
      (a) => a.slug === slugOrId || a.id === slugOrId || a.sourceId === slugOrId,
    );
    if (this.rsnraLive && (!localArtist || localArtist.source === 'rsnra')) {
      try {
        return await this.rsnra.loadArtist(localArtist?.slug ?? slugOrId);
      } catch {
        // Fallback to cached catalog.
      }
    }
    if (!localArtist) return null;
    const tracks = this.catalog.tracks.filter(
      (t) => t.artistId === localArtist.id || t.artist === localArtist.name,
    );
    const albums = this.catalog.albums.filter((a) => a.artist === localArtist.name);
    return { artist: localArtist, albums, tracks };
  }

  async loadAlbum(idOrSlug: string): Promise<MusicAlbum | null> {
    const cached = this.catalog.albums.find((a) => a.id === idOrSlug || a.sourceId === idOrSlug);
    if (this.rsnraLive && (!cached || cached.source === 'rsnra')) {
      try {
        return await this.rsnra.loadAlbum(cached?.sourceId ?? idOrSlug);
      } catch {
        // Fallback to cached album.
      }
    }
    return cached ?? null;
  }

  async browseRadio(tag?: string, query?: string): Promise<readonly RadioStation[]> {
    try {
      const base = 'https://de1.api.radio-browser.info/json';
      const url = query?.trim()
        ? `${base}/stations/byname/${encodeURIComponent(query.trim())}?limit=18&hidebroken=true&order=votes&reverse=true`
        : tag?.trim()
          ? `${base}/stations/bytag/${encodeURIComponent(tag.trim())}?limit=18&hidebroken=true&order=votes&reverse=true`
          : `${base}/stations/topvote/18?hidebroken=true`;
      const res = await fetch(url);
      if (res.ok) {
        const rows = (await res.json()) as readonly {
          readonly stationuuid: string;
          readonly name: string;
          readonly url_resolved: string;
          readonly favicon?: string;
          readonly country?: string;
          readonly tags?: string;
          readonly bitrate?: number;
          readonly codec?: string;
        }[];
        const live = rows
          .filter((r) => Boolean(r.url_resolved))
          .map((r): RadioStation => ({
            id: `radio:${r.stationuuid}`,
            name: r.name.trim(),
            streamUrl: r.url_resolved,
            ...(r.favicon?.startsWith('http') ? { artworkUrl: r.favicon } : {}),
            country: r.country ?? '',
            tags: (r.tags ?? '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 4),
            bitrateKbps: r.bitrate ?? 128,
            codec: r.codec ?? 'MP3',
          }));
        if (live.length > 0) return live;
      }
    } catch {
      // Offline / CORS fallback stations.
    }
    if (!tag && !query) return FALLBACK_RADIO;
    const needle = (query || tag || '').toLowerCase();
    return FALLBACK_RADIO.filter(
      (s) =>
        s.name.toLowerCase().includes(needle) ||
        s.tags.some((t) => t.toLowerCase().includes(needle)),
    );
  }

  async nextWaveTrack(
    lastTrackId?: number,
    outcome?: 'completed' | 'skipped',
  ): Promise<MusicTrack | null> {
    if (this.rsnraLive) {
      const next = await this.rsnra.nextWaveTrack(lastTrackId, outcome).catch(() => null);
      if (next) return next;
    }
    const pool = this.catalog.tracks.filter((t) => t.rsnraTrackId !== lastTrackId);
    return pool[Math.floor(Math.random() * pool.length)] ?? this.catalog.tracks[0] ?? null;
  }

  async play(track: MusicTrack, queue: readonly MusicTrack[], index: number): Promise<void> {
    this.queue = queue.length > 0 ? queue : [track];
    this.queueIndex = Math.max(0, Math.min(this.queue.length - 1, index));
    this.playing = true;
    await this.audio.play(track.streamUrl, track.durationMs, hashSeed(track.id));
    if (this.rsnraLive && track.source === 'rsnra') {
      void this.rsnra.reportPlay(track, 0);
    }
    this.emit({
      kind: 'playback',
      playing: true,
      buffering: false,
      currentTrack: track,
      queue: this.queue,
      queueIndex: this.queueIndex,
      positionMs: 0,
      durationMs: track.durationMs || 198_000,
      sinkBackend: 'web-audio-dsp',
      outputSampleRateHz: 48_000,
    });
  }

  async togglePlayPause(): Promise<void> {
    this.playing = !this.playing;
    this.audio.setPlaying(this.playing);
    this.emit({ kind: 'playback', playing: this.playing });
  }

  async next(): Promise<void> {
    if (this.queue.length === 0) return;
    const nextIdx =
      this.repeat === 'one'
        ? this.queueIndex
        : this.shuffle && this.queue.length > 1
          ? (this.queueIndex + 1 + Math.floor(Math.random() * (this.queue.length - 1))) %
            this.queue.length
          : this.queueIndex + 1;
    if (nextIdx >= this.queue.length) {
      if (this.repeat === 'all') {
        await this.play(this.queue[0]!, this.queue, 0);
      } else {
        this.playing = false;
        this.audio.setPlaying(false);
        this.emit({ kind: 'playback', playing: false });
      }
      return;
    }
    const target = this.queue[nextIdx];
    if (target) await this.play(target, this.queue, nextIdx);
  }

  async previous(): Promise<void> {
    if (this.queue.length === 0) return;
    const prevIdx =
      this.queueIndex > 0 ? this.queueIndex - 1 : this.repeat === 'all' ? this.queue.length - 1 : 0;
    const target = this.queue[prevIdx];
    if (target) await this.play(target, this.queue, prevIdx);
  }

  async seek(positionMs: number): Promise<void> {
    this.audio.seek(positionMs);
    this.emit({ kind: 'position', positionMs });
  }

  async setVolume(volume: number, muted = false): Promise<void> {
    this.volume = volume;
    this.muted = muted;
    this.audio.setVolume(volume, muted);
    this.emit({ kind: 'playback', volume, muted });
  }

  async setModes(shuffle: boolean, repeat: RepeatMode): Promise<void> {
    this.shuffle = shuffle;
    this.repeat = repeat;
  }

  async setEq(eq: EqConfig): Promise<void> {
    this.eq = eq;
    this.audio.setEq(eq);
    this.emit({ kind: 'playback', eq });
  }

  async getLyrics(track: MusicTrack): Promise<LyricsDocument> {
    const live = await fetchSyncedLyrics(track, { rsnraApiBase: this.rsnra.apiBase });
    if (live.kind !== 'none') return live;
    return {
      kind: 'word-synced',
      source: 'demo-karaoke',
      lines: parseLrc(DEMO_WORD_SYNCED_LRC),
      offsetMs: track.lyricsOffsetMs,
    };
  }

  async toggleLike(track: MusicTrack): Promise<boolean> {
    if (this.rsnra.signedIn && track.rsnraTrackId !== undefined) {
      return this.rsnra.toggleSavedTrack(track.rsnraTrackId);
    }
    return !track.liked;
  }

  async downloadTrack(_track: MusicTrack): Promise<boolean> {
    return true;
  }

  async createPlaylist(name: string, description?: string): Promise<MusicPlaylist> {
    const pl: MusicPlaylist = {
      id: `pl-${Date.now().toString(36)}`,
      source: 'local',
      name,
      ...(description ? { description } : {}),
      tracks: [],
      trackCount: 0,
      editable: true,
    };
    this.playlists = [pl, ...this.playlists];
    this.catalog = { ...this.catalog, playlists: this.playlists };
    return pl;
  }

  async addToPlaylist(playlistId: string, track: MusicTrack): Promise<void> {
    this.playlists = this.playlists.map((p) =>
      p.id === playlistId
        ? {
            ...p,
            tracks: [...p.tracks, track],
            trackCount: p.tracks.length + 1,
            ...(p.artworkUrl || track.artworkUrl
              ? { artworkUrl: p.artworkUrl ?? track.artworkUrl }
              : {}),
          }
        : p,
    );
    this.catalog = { ...this.catalog, playlists: this.playlists };
  }

  async loginRsnraPassword(email: string, password: string) {
    const user = await this.rsnra.loginWithPassword(email, password);
    try {
      if (typeof localStorage !== 'undefined' && this.rsnra.accessToken) {
        localStorage.setItem('yuzu.music.rsnra.jwt', this.rsnra.accessToken);
      }
    } catch {
      // Ignore storage errors.
    }
    return { label: user.displayName ?? user.email };
  }

  async getRsnraAuthUrl(redirectUri = 'https://rsnra.link/auth/callback') {
    const state = Math.random().toString(36).slice(2);
    return { url: this.rsnra.authorizeUrl(redirectUri, state), state };
  }

  async completeRsnraAuth(code: string, redirectUri: string) {
    const user = await this.rsnra.exchangeOAuthCode(code, redirectUri);
    try {
      if (typeof localStorage !== 'undefined' && this.rsnra.accessToken) {
        localStorage.setItem('yuzu.music.rsnra.jwt', this.rsnra.accessToken);
      }
    } catch {
      // Ignore storage errors.
    }
    return { label: user.displayName ?? user.email };
  }

  async signOutRsnra() {
    this.rsnra.signOut();
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem('yuzu.music.rsnra.jwt');
    } catch {
      // Ignore storage errors.
    }
  }

  async startSpotifyLogin() {
    const authorizeUrl =
      'https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F';
    this.spotify = {
      ...this.spotify,
      zeroconfActive: true,
      detail: 'Open Spotify on your phone → Devices → “YuzuOS Music”',
    };
    return { authorizeUrl, deviceName: this.spotify.deviceName, spotify: this.spotify };
  }

  async startSpotifyZeroConf() {
    this.spotify = {
      ...this.spotify,
      zeroconfActive: true,
      detail: 'Open Spotify on your phone → Devices → “YuzuOS Music”',
    };
    return { message: this.spotify.detail, spotify: this.spotify };
  }

  async beginSpotifyPkce(clientId: string) {
    const redirectUri = 'http://127.0.0.1:43821/callback';
    const state = Math.random().toString(36).slice(2);
    const scopes = 'user-read-private user-library-read playlist-read-private';
    const authorizeUrl =
      `https://accounts.spotify.com/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}` +
      `&scope=${encodeURIComponent(scopes)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}`;
    this.spotify = { ...this.spotify, hasByoClientId: true };
    return { authorizeUrl, redirectUri, state };
  }

  dispose(): void {
    this.audio.dispose();
    this.listeners.clear();
  }
}
