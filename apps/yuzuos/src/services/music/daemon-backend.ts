/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  EqConfig,
  LyricsDocument,
  MusicAlbum,
  MusicArtist,
  MusicBackend,
  MusicBackendEvent,
  MusicCatalog,
  MusicPlaylist,
  MusicTrack,
  ProviderStatus,
  RadioStation,
  RepeatMode,
  SpotifyAccountState,
} from '@kgx/desktop/programs';
import { systemFolder } from '../../apps/folders.js';
import {
  createUnixRpcClient,
  probeUnixSocket,
  yuzuRuntimeSocket,
  type UnixRpcClient,
} from '../continuity/ipc.js';

function defaultMusicdBin(env: NodeJS.ProcessEnv): string {
  const fromSystem = systemFolder(env, 'dist/daemons/yuzu-musicd');
  const hereUrl: string | undefined = import.meta.url;
  const here = hereUrl ? dirname(fileURLToPath(hereUrl)) : undefined;
  const candidates = [
    ...(fromSystem ? [fromSystem] : []),
    ...(here
      ? [
          resolve(here, '../../../dist/daemons/yuzu-musicd'),
          resolve(here, '../../daemons/yuzu-musicd'),
        ]
      : []),
    '/usr/libexec/yuzu-musicd',
  ];
  return candidates.find((p) => existsSync(p)) ?? candidates[0]!;
}

interface DaemonPlaybackSnapshot {
  readonly playing?: boolean;
  readonly buffering?: boolean;
  readonly currentTrack?: MusicTrack | null;
  readonly positionMs?: number;
  readonly durationMs?: number;
  readonly volume?: number;
  readonly muted?: boolean;
  readonly shuffle?: boolean;
  readonly repeat?: RepeatMode;
  readonly queue?: readonly MusicTrack[];
  readonly queueIndex?: number;
  readonly eq?: EqConfig;
  readonly sinkBackend?: string;
  readonly outputSampleRateHz?: number;
}

interface DaemonHomeResponse {
  readonly rsnra?: {
    readonly tracks?: readonly MusicTrack[];
    readonly albums?: readonly MusicAlbum[];
    readonly artists?: readonly MusicArtist[];
    readonly playlists?: readonly MusicPlaylist[];
  };
  readonly local?: {
    readonly tracks?: readonly MusicTrack[];
    readonly albums?: readonly MusicAlbum[];
    readonly artists?: readonly MusicArtist[];
  };
  readonly subsonic?: {
    readonly tracks?: readonly MusicTrack[];
    readonly albums?: readonly MusicAlbum[];
    readonly artists?: readonly MusicArtist[];
  };
  readonly playlists?: readonly MusicPlaylist[];
  readonly providers?: readonly ProviderStatus[];
}

interface DaemonStatusResponse {
  readonly playback?: DaemonPlaybackSnapshot;
  readonly providers?: readonly ProviderStatus[];
  readonly spotify?: SpotifyAccountState;
  readonly fft?: readonly number[];
}

/**
 * Real Linux `MusicBackend` bound strictly to `$XDG_RUNTIME_DIR/yuzu/musicd.sock` (`yuzu-musicd`).
 * Zero mocks or synthetic fallbacks on Linux: decodes via PipeWire + Symphonia, runs embedded
 * `librespot` Spotify Connect, and connects live to `rsnra.link`, local FLAC, OpenSubsonic,
 * Jellyfin, YouTube Music, SoundCloud, Bandcamp, Radio Browser, LRCLIB/Clashgram, and MPRIS2.
 */
export class YuzuMusicdBackend implements MusicBackend {
  readonly kind = 'daemon' as const;
  private readonly rpc: UnixRpcClient;
  private readonly listeners = new Set<(event: MusicBackendEvent) => void>();
  private unsubRpc: (() => void) | null = null;
  private ownedSpawn: ReturnType<typeof spawn> | null = null;

  constructor(
    env: NodeJS.ProcessEnv = process.env,
    report: (error: unknown) => void = () => undefined,
  ) {
    const socketPath = yuzuRuntimeSocket('musicd.sock', 'YUZU_MUSICD_SOCKET', env);
    const binaryPath = defaultMusicdBin(env);
    this.rpc = createUnixRpcClient({
      socketPath,
      binaryPath,
      defaultTimeoutMs: 25_000,
      report,
      ensureRunning: async () => {
        if (await probeUnixSocket(socketPath)) return true;
        if (!existsSync(binaryPath)) return false;
        try {
          mkdirSync(dirname(socketPath), { recursive: true, mode: 0o700 });
          this.ownedSpawn = spawn(binaryPath, [], {
            env: { ...env, YUZU_MUSICD_SOCKET: socketPath },
            stdio: 'ignore',
            detached: true,
          });
          this.ownedSpawn.unref();
        } catch (err) {
          report(err);
          return false;
        }
        for (let i = 0; i < 30; i += 1) {
          await new Promise((r) => setTimeout(r, 120));
          if (await probeUnixSocket(socketPath)) return true;
        }
        return false;
      },
    });

    this.unsubRpc = this.rpc.subscribe((raw) => {
      const ev = raw.event;
      if (ev === 'playback.state' && raw.state && typeof raw.state === 'object') {
        const st = raw.state as DaemonPlaybackSnapshot;
        this.emit({ kind: 'playback', ...st });
      } else if (ev === 'playback.position') {
        this.emit({
          kind: 'position',
          ...(typeof raw.positionMs === 'number' ? { positionMs: raw.positionMs } : {}),
          ...(typeof raw.durationMs === 'number' ? { durationMs: raw.durationMs } : {}),
        });
      } else if (ev === 'playback.fft' && Array.isArray(raw.fft)) {
        this.emit({ kind: 'fft', fft: raw.fft as readonly number[] });
      } else if (ev === 'spotify.state' && raw.spotify && typeof raw.spotify === 'object') {
        this.emit({ kind: 'spotify', spotify: raw.spotify as SpotifyAccountState });
      } else if (ev === 'playback.error' && typeof raw.message === 'string') {
        this.emit({ kind: 'error', message: raw.message });
      } else if (ev === 'library.updated') {
        this.emit({ kind: 'library' });
      }
    });
  }

  subscribe(listener: (event: MusicBackendEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(ev: MusicBackendEvent): void {
    for (const fn of this.listeners) fn(ev);
  }

  async loadHome() {
    const [home, status] = await Promise.all([
      this.rpc.call<DaemonHomeResponse>('catalog.home', {}),
      this.rpc.call<DaemonStatusResponse>('status', {}),
    ]);
    const tracks: MusicTrack[] = [
      ...(home.rsnra?.tracks ?? []),
      ...(home.local?.tracks ?? []),
      ...(home.subsonic?.tracks ?? []),
    ];
    const albums: MusicAlbum[] = [
      ...(home.rsnra?.albums ?? []),
      ...(home.local?.albums ?? []),
      ...(home.subsonic?.albums ?? []),
    ];
    const artists: MusicArtist[] = [
      ...(home.rsnra?.artists ?? []),
      ...(home.local?.artists ?? []),
      ...(home.subsonic?.artists ?? []),
    ];
    const playlists: MusicPlaylist[] = [...(home.playlists ?? [])];
    const providers = home.providers ?? status.providers ?? [];
    const rsnraProvider = providers.find((p) => p.source === 'rsnra');
    if (status.playback) {
      this.emit({ kind: 'playback', ...status.playback });
    }
    return {
      catalog: { tracks, albums, artists, playlists },
      providers,
      spotify: status.spotify ?? {
        connected: false,
        zeroconfActive: false,
        deviceName: 'YuzuOS Music',
        hasByoClientId: false,
        byoAuthenticated: false,
        detail: 'ZeroConf Spotify Connect or personal Client ID (PKCE)',
      },
      rsnraLive: (home.rsnra?.tracks?.length ?? 0) > 0 || (home.rsnra?.artists?.length ?? 0) > 0,
      rsnraSignedIn: Boolean(rsnraProvider?.accountLabel),
      ...(rsnraProvider?.accountLabel ? { rsnraUserLabel: rsnraProvider.accountLabel } : {}),
    };
  }

  async search(query: string): Promise<MusicCatalog> {
    const res = await this.rpc.call<{
      readonly tracks?: readonly MusicTrack[];
      readonly albums?: readonly MusicAlbum[];
      readonly artists?: readonly MusicArtist[];
    }>('catalog.search', { query, limit: 24 });
    return {
      tracks: res.tracks ?? [],
      albums: res.albums ?? [],
      artists: res.artists ?? [],
      playlists: [],
    };
  }

  async loadArtist(slugOrId: string) {
    const res = await this.rpc.call<{
      readonly artist: MusicArtist;
      readonly albums: readonly MusicAlbum[];
      readonly tracks: readonly MusicTrack[];
    }>('catalog.artist', { slug: slugOrId });
    return res.artist ? res : null;
  }

  async loadAlbum(idOrSlug: string): Promise<MusicAlbum | null> {
    const res = await this.rpc.call<{ readonly album?: MusicAlbum }>('catalog.album', {
      id: idOrSlug,
    });
    return res.album ?? null;
  }

  async browseRadio(tag?: string, query?: string): Promise<readonly RadioStation[]> {
    const res = await this.rpc.call<{ readonly stations?: readonly RadioStation[] }>(
      'radio.browse',
      {
        ...(tag ? { tag } : {}),
        ...(query ? { query } : {}),
        limit: 24,
      },
    );
    return res.stations ?? [];
  }

  async nextWaveTrack(
    lastTrackId?: number,
    outcome?: 'completed' | 'skipped',
  ): Promise<MusicTrack | null> {
    const res = await this.rpc.call<{ readonly track?: MusicTrack | null }>('rsnra.wave_next', {
      ...(lastTrackId !== undefined ? { lastTrackId } : {}),
      ...(outcome ? { lastOutcome: outcome } : {}),
    });
    return res.track ?? null;
  }

  async play(track: MusicTrack, queue: readonly MusicTrack[], index: number): Promise<void> {
    await this.rpc.call('playback.play', { track, queue, index });
  }

  async togglePlayPause(): Promise<void> {
    await this.rpc.call('playback.toggle', {});
  }

  async next(): Promise<void> {
    await this.rpc.call('playback.next', {});
  }

  async previous(): Promise<void> {
    await this.rpc.call('playback.previous', {});
  }

  async seek(positionMs: number): Promise<void> {
    await this.rpc.call('playback.seek', { positionMs: Math.max(0, Math.round(positionMs)) });
  }

  async setVolume(volume: number, muted = false): Promise<void> {
    await this.rpc.call('playback.volume', { volume, muted });
  }

  async setModes(shuffle: boolean, repeat: RepeatMode): Promise<void> {
    await this.rpc.call('playback.modes', { shuffle, repeat });
  }

  async setEq(eq: EqConfig): Promise<void> {
    await this.rpc.call('playback.eq', { ...eq });
  }

  async getLyrics(track: MusicTrack): Promise<LyricsDocument> {
    return this.rpc.call<LyricsDocument>('lyrics.get', { track });
  }

  async toggleLike(track: MusicTrack): Promise<boolean> {
    if (track.source === 'rsnra' && track.rsnraTrackId !== undefined) {
      const res = await this.rpc.call<{ readonly saved: boolean }>('rsnra.toggle_save', {
        trackId: track.rsnraTrackId,
      });
      return res.saved;
    }
    const res = await this.rpc.call<{ readonly liked: boolean }>('library.toggle_like', {
      trackId: track.id,
      liked: !track.liked,
    });
    return res.liked;
  }

  async downloadTrack(track: MusicTrack): Promise<boolean> {
    const res = await this.rpc.call<{ readonly ok?: boolean }>('cache.download', { track });
    return res.ok === true;
  }

  async createPlaylist(name: string, description?: string): Promise<MusicPlaylist> {
    const res = await this.rpc.call<{ readonly playlist: MusicPlaylist }>('playlist.create', {
      name,
      ...(description ? { description } : {}),
    });
    return res.playlist;
  }

  async addToPlaylist(playlistId: string, track: MusicTrack): Promise<void> {
    await this.rpc.call('playlist.add_track', { playlistId, track });
  }

  async loginRsnraPassword(email: string, password: string) {
    const res = await this.rpc.call<{
      readonly user?: { readonly displayName?: string; readonly email?: string };
    }>('rsnra.login_password', { email, password });
    return { label: res.user?.displayName ?? res.user?.email ?? email };
  }

  async getRsnraAuthUrl(redirectUri = 'https://rsnra.link/auth/callback') {
    return this.rpc.call<{ readonly url: string; readonly state: string }>('rsnra.auth_url', {
      redirectUri,
    });
  }

  async completeRsnraAuth(code: string, redirectUri: string) {
    const res = await this.rpc.call<{
      readonly user?: { readonly displayName?: string; readonly email?: string };
    }>('rsnra.exchange_code', { code, redirectUri });
    return { label: res.user?.displayName ?? res.user?.email ?? 'rsnra.link Member' };
  }

  async signOutRsnra(): Promise<void> {
    await this.rpc.call('rsnra.sign_out', {});
  }

  async startSpotifyLogin() {
    return this.rpc.call<{
      readonly authorizeUrl: string;
      readonly deviceName: string;
      readonly spotify: SpotifyAccountState;
    }>('spotify.login_start', {});
  }

  async startSpotifyZeroConf() {
    return this.rpc.call<{ readonly message: string; readonly spotify: SpotifyAccountState }>(
      'spotify.start_zeroconf',
      {},
    );
  }

  async beginSpotifyPkce(clientId: string) {
    return this.rpc.call<{
      readonly authorizeUrl: string;
      readonly redirectUri: string;
      readonly state: string;
    }>('spotify.byo_begin', { clientId, port: 43821 });
  }

  async completeSpotifyPkce(code: string, state: string): Promise<SpotifyAccountState> {
    const res = await this.rpc.call<{ readonly spotify: SpotifyAccountState }>(
      'spotify.byo_complete',
      { code, state },
    );
    return res.spotify;
  }

  async disconnectSpotify(): Promise<void> {
    await this.rpc.call('spotify.disconnect', {});
  }

  async scanLocalFolders(folders?: readonly string[]): Promise<number> {
    const res = await this.rpc.call<{ readonly count?: number }>(
      'local.scan',
      folders && folders.length > 0 ? { folders } : {},
    );
    return res.count ?? 0;
  }

  async configureSubsonic(cfg: {
    readonly url: string;
    readonly username: string;
    readonly password: string;
  }): Promise<void> {
    await this.rpc.call('subsonic.configure', {
      baseUrl: cfg.url,
      username: cfg.username,
      password: cfg.password,
    });
  }

  async configureJellyfin(cfg: {
    readonly url: string;
    readonly apiKey: string;
    readonly userId: string;
  }): Promise<void> {
    await this.rpc.call('jellyfin.configure', {
      baseUrl: cfg.url,
      apiKey: cfg.apiKey,
      userId: cfg.userId,
    });
  }

  async openLocalFile(path: string): Promise<MusicTrack | null> {
    const res = await this.rpc.call<{ readonly track?: MusicTrack }>('local.open_file', { path });
    return res.track ?? null;
  }

  dispose(): void {
    this.unsubRpc?.();
    this.unsubRpc = null;
    this.listeners.clear();
  }
}

export function createNativeMusicBackend(
  env: NodeJS.ProcessEnv = process.env,
  report: (error: unknown) => void = () => undefined,
): YuzuMusicdBackend {
  return new YuzuMusicdBackend(env, report);
}
