/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CastPort } from '../../cast/session.js';
import type { StorePort } from '../../core/ports.js';
import type { Value } from '../../core/value.js';

export type MusicSourceId =
  | 'rsnra'
  | 'local'
  | 'spotify'
  | 'subsonic'
  | 'jellyfin'
  | 'ytmusic'
  | 'soundcloud'
  | 'bandcamp'
  | 'radio';

export type MusicNavSection =
  | 'home'
  | 'browse'
  | 'radio'
  | 'recent'
  | 'artists'
  | 'albums'
  | 'songs'
  | 'genres'
  | 'downloaded'
  | 'search'
  | `source:${MusicSourceId}`
  | `playlist:${string}`
  | `artist:${string}`
  | `album:${string}`;

export type RepeatMode = 'off' | 'all' | 'one';

export type EqPresetId =
  'flat' | 'acoustic' | 'electronic' | 'rock' | 'late-night' | 'vocal' | 'bass-boost' | 'custom';

export interface MusicTrack {
  readonly id: string;
  readonly source: MusicSourceId;
  readonly sourceId: string;
  readonly title: string;
  readonly artist: string;
  readonly artistId?: string;
  readonly artistSlug?: string;
  readonly album: string;
  readonly albumId?: string;
  readonly trackNumber: number;
  readonly discNumber: number;
  readonly durationMs: number;
  readonly artworkUrl?: string;
  readonly streamUrl?: string;
  readonly localPath?: string;
  readonly qualityBadge?: string;
  readonly sampleRateHz?: number;
  readonly bitDepth?: number;
  readonly bitrateKbps?: number;
  readonly replayGainDb?: number;
  readonly genre?: string;
  readonly year?: number;
  readonly liked: boolean;
  readonly downloaded: boolean;
  readonly lyricsOffsetMs: number;
  readonly externalUrl?: string;
  readonly rsnraTrackId?: number;
  readonly rsnraReleaseId?: number;
  readonly rsnraArtistId?: number;
}

export interface MusicSocialLink {
  readonly label: string;
  readonly url: string;
  readonly icon: string;
}

export interface MusicConcert {
  readonly id: string;
  readonly title: string;
  readonly venueName: string;
  readonly city: string;
  readonly country?: string;
  readonly startsAt: string;
  readonly ticketUrl?: string;
}

export interface MusicArtist {
  readonly id: string;
  readonly source: MusicSourceId;
  readonly sourceId: string;
  readonly name: string;
  readonly slug?: string;
  readonly bio?: string;
  readonly avatarUrl?: string;
  readonly profileUrl?: string;
  readonly merchUrl?: string;
  readonly genres: readonly string[];
  readonly socialLinks: readonly MusicSocialLink[];
  readonly concerts: readonly MusicConcert[];
}

export interface MusicAlbum {
  readonly id: string;
  readonly source: MusicSourceId;
  readonly sourceId: string;
  readonly title: string;
  readonly artist: string;
  readonly artistSlug?: string;
  readonly releaseType?: string;
  readonly releaseDate?: string;
  readonly artworkUrl?: string;
  readonly genres: readonly string[];
  readonly tracks: readonly MusicTrack[];
  readonly externalUrl?: string;
}

export interface MusicPlaylist {
  readonly id: string;
  readonly source: MusicSourceId;
  readonly name: string;
  readonly description?: string;
  readonly artworkUrl?: string;
  readonly tracks: readonly MusicTrack[];
  readonly trackCount: number;
  readonly editable: boolean;
}

export interface RadioStation {
  readonly id: string;
  readonly name: string;
  readonly streamUrl: string;
  readonly artworkUrl?: string;
  readonly country: string;
  readonly tags: readonly string[];
  readonly bitrateKbps: number;
  readonly codec: string;
}

export interface LyricWord {
  readonly startMs: number;
  readonly endMs: number;
  readonly text: string;
}

export interface LyricLine {
  readonly startMs: number;
  readonly endMs?: number;
  readonly text: string;
  readonly words: readonly LyricWord[];
}

export interface LyricsDocument {
  readonly kind: 'word-synced' | 'line-synced' | 'plain' | 'none';
  readonly source: string;
  readonly lines: readonly LyricLine[];
  readonly plain?: string;
  readonly offsetMs: number;
}

export interface EqConfig {
  readonly enabled: boolean;
  readonly preset: EqPresetId;
  readonly gainsDb: readonly [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  readonly preampDb: number;
  readonly loudnessNorm: boolean;
  readonly crossfadeSecs: number;
  readonly exclusivePassthrough: boolean;
}

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_PRESETS: Readonly<Record<Exclude<EqPresetId, 'custom'>, EqConfig['gainsDb']>> = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  acoustic: [3, 2.5, 1.5, 0.5, 1.5, 1.5, 2.5, 3, 2.5, 1.5],
  electronic: [4.5, 3.8, 1.5, 0, -1.5, 1.5, 1, 2.5, 4, 4.5],
  rock: [4.2, 3, 2, 0.5, -1, -0.5, 1.5, 3, 3.8, 4],
  'late-night': [-2, -1, 1.5, 2.5, 3, 3, 2, 1, -1.5, -2.5],
  vocal: [-2, -1.5, -0.5, 1.5, 3.5, 4, 3, 1.5, 0, -1],
  'bass-boost': [5.5, 4.5, 3, 1.5, 0, 0, 0, 0.5, 0.5, 0.5],
};

export const DEFAULT_EQ: EqConfig = {
  enabled: false,
  preset: 'flat',
  gainsDb: EQ_PRESETS.flat,
  preampDb: 0,
  loudnessNorm: true,
  crossfadeSecs: 0,
  exclusivePassthrough: false,
};

export interface ProviderStatus {
  readonly source: MusicSourceId;
  readonly name: string;
  readonly connected: boolean;
  readonly defaultPinned: boolean;
  readonly accountLabel?: string;
  readonly detail?: string;
}

export interface SpotifyAccountState {
  readonly connected: boolean;
  readonly zeroconfActive: boolean;
  readonly deviceName: string;
  readonly username?: string;
  readonly hasByoClientId: boolean;
  readonly byoAuthenticated: boolean;
  readonly detail: string;
}

export interface ArtworkPalette {
  readonly primary: readonly [number, number, number];
  readonly secondary: readonly [number, number, number];
  readonly tertiary: readonly [number, number, number];
  readonly accent: readonly [number, number, number];
}

export interface MusicCatalog {
  readonly tracks: readonly MusicTrack[];
  readonly albums: readonly MusicAlbum[];
  readonly artists: readonly MusicArtist[];
  readonly playlists: readonly MusicPlaylist[];
}

export interface MusicState {
  readonly section: MusicNavSection;
  readonly searchQuery: string;
  readonly searching: boolean;
  readonly loading: boolean;
  readonly error?: string;
  readonly notice?: string;
  readonly providers: readonly ProviderStatus[];
  readonly spotify: SpotifyAccountState;
  readonly rsnraSignedIn: boolean;
  readonly rsnraUserLabel?: string;
  readonly rsnraLive: boolean;
  readonly catalog: MusicCatalog;
  readonly searchResults: MusicCatalog;
  readonly radioStations: readonly RadioStation[];
  readonly radioTag: string;
  readonly selectedArtist?: {
    readonly artist: MusicArtist;
    readonly albums: readonly MusicAlbum[];
    readonly tracks: readonly MusicTrack[];
  };
  readonly selectedAlbum?: MusicAlbum;
  readonly playing: boolean;
  readonly buffering: boolean;
  readonly currentTrack: MusicTrack | null;
  readonly positionMs: number;
  readonly durationMs: number;
  readonly volume: number;
  readonly muted: boolean;
  readonly shuffle: boolean;
  readonly repeat: RepeatMode;
  readonly queue: readonly MusicTrack[];
  readonly queueIndex: number;
  readonly history: readonly MusicTrack[];
  readonly lyrics: LyricsDocument;
  readonly lyricsLoading: boolean;
  readonly lyricsMode: 'off' | 'split' | 'full';
  readonly queueOpen: boolean;
  readonly eqOpen: boolean;
  readonly accountsOpen: boolean;
  readonly miniPlayer: boolean;
  readonly eq: EqConfig;
  readonly fft: readonly number[];
  readonly palette: ArtworkPalette;
  readonly waveMode: boolean;
  readonly sinkBackend: string;
  readonly outputSampleRateHz: number;
}

export interface MusicBackendEvent {
  readonly kind: 'playback' | 'position' | 'fft' | 'library' | 'spotify' | 'error';
  readonly playing?: boolean;
  readonly buffering?: boolean;
  readonly positionMs?: number;
  readonly durationMs?: number;
  readonly volume?: number;
  readonly muted?: boolean;
  readonly currentTrack?: MusicTrack | null;
  readonly queue?: readonly MusicTrack[];
  readonly queueIndex?: number;
  readonly fft?: readonly number[];
  readonly eq?: EqConfig;
  readonly sinkBackend?: string;
  readonly outputSampleRateHz?: number;
  readonly spotify?: SpotifyAccountState;
  readonly message?: string;
}

export interface MusicBackend {
  readonly kind: 'daemon' | 'web';
  subscribe(listener: (event: MusicBackendEvent) => void): () => void;
  loadHome(): Promise<{
    readonly catalog: MusicCatalog;
    readonly providers: readonly ProviderStatus[];
    readonly spotify: SpotifyAccountState;
    readonly rsnraLive: boolean;
    readonly rsnraSignedIn: boolean;
    readonly rsnraUserLabel?: string;
  }>;
  search(query: string): Promise<MusicCatalog>;
  loadArtist(slugOrId: string): Promise<{
    readonly artist: MusicArtist;
    readonly albums: readonly MusicAlbum[];
    readonly tracks: readonly MusicTrack[];
  } | null>;
  loadAlbum(idOrSlug: string): Promise<MusicAlbum | null>;
  browseRadio(tag?: string, query?: string): Promise<readonly RadioStation[]>;
  nextWaveTrack(
    lastTrackId?: number,
    outcome?: 'completed' | 'skipped',
  ): Promise<MusicTrack | null>;
  play(track: MusicTrack, queue: readonly MusicTrack[], index: number): Promise<void>;
  togglePlayPause(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  seek(positionMs: number): Promise<void>;
  setVolume(volume: number, muted?: boolean): Promise<void>;
  setModes(shuffle: boolean, repeat: RepeatMode): Promise<void>;
  setEq(eq: EqConfig): Promise<void>;
  getLyrics(track: MusicTrack): Promise<LyricsDocument>;
  toggleLike(track: MusicTrack): Promise<boolean>;
  downloadTrack(track: MusicTrack): Promise<boolean>;
  createPlaylist(name: string, description?: string): Promise<MusicPlaylist>;
  addToPlaylist(playlistId: string, track: MusicTrack): Promise<void>;
  scanLocalFolders?(folders?: readonly string[]): Promise<number>;
  openLocalFile?(path: string): Promise<MusicTrack | null>;
  loginRsnraPassword?(email: string, password: string): Promise<{ readonly label: string }>;
  getRsnraAuthUrl?(redirectUri?: string): Promise<{ readonly url: string; readonly state: string }>;
  completeRsnraAuth?(code: string, redirectUri: string): Promise<{ readonly label: string }>;
  signOutRsnra?(): Promise<void>;
  startSpotifyLogin?(): Promise<{
    readonly authorizeUrl: string;
    readonly deviceName: string;
    readonly spotify: SpotifyAccountState;
  }>;
  startSpotifyZeroConf?(): Promise<{
    readonly message: string;
    readonly spotify: SpotifyAccountState;
  }>;
  beginSpotifyPkce?(clientId: string): Promise<{
    readonly authorizeUrl: string;
    readonly redirectUri: string;
    readonly state: string;
  }>;
  completeSpotifyPkce?(code: string, state: string): Promise<SpotifyAccountState>;
  disconnectSpotify?(): Promise<void>;
  configureSubsonic?(cfg: {
    readonly url: string;
    readonly username: string;
    readonly password: string;
  }): Promise<void>;
  configureJellyfin?(cfg: {
    readonly url: string;
    readonly apiKey: string;
    readonly userId: string;
  }): Promise<void>;
  dispose(): void;
}

export interface NowPlayingBridge {
  readonly publish: (info: {
    readonly playing: boolean;
    readonly title: string;
    readonly artist: string;
    readonly album?: string;
    readonly artworkUrl?: string;
    readonly source?: string;
    readonly appId: string;
  }) => void;
  readonly bindControls: (handlers: {
    readonly toggle: () => void;
    readonly next: () => void;
    readonly previous: () => void;
  }) => () => void;
}

export interface MusicHost {
  readonly store?: StorePort;
  readonly cast?: CastPort;
  readonly nowPlaying?: NowPlayingBridge;
  readonly openLink?: (url: string) => void;
  readonly pickMusicFolder?: () => Promise<string | null>;
  readonly pickAudioFiles?: () => Promise<readonly string[]>;
  readonly report?: (message: string) => void;
}

export type MusicStoreValue = Value<MusicState>;
