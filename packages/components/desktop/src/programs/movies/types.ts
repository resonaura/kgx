/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  MediaAspectMode,
  MediaAudioTrack,
  MediaChapter,
  MediaStreamSource,
  MediaSubtitleTrack,
  SubtitleStylePrefs,
} from '@kgx/shell';

export type MovieKind = 'movie' | 'series';
export type MovieProviderTag = 'local' | 'jellyfin' | 'lampa' | 'direct';
export type MoviesNavTab = 'home' | 'library' | 'discover' | 'search';
export type CinemaLanguageCode = 'en' | 'uk' | 'ru' | 'de' | 'fr' | 'es' | 'pl';
export type CinemaLanguagePref = 'auto' | CinemaLanguageCode;
export type CinemaSubtitlePref = 'off' | 'auto' | CinemaLanguageCode;

export interface CinemaPreferences {
  /** Ordered artwork/title languages (empty = Auto system locale). */
  readonly artworkLangs: readonly CinemaLanguageCode[];
  /** Ordered audio/voiceover priority list (empty = Auto/Original). */
  readonly audioLangs: readonly CinemaLanguageCode[];
  /** Ordered subtitle priority list (empty = Off unless subtitleMode === 'auto'). */
  readonly subtitleLangs: readonly CinemaLanguageCode[];
  /** When `subtitleLangs` is empty, 'auto' picks the default track; 'off' disables subtitles. */
  readonly subtitleMode: 'auto' | 'off' | 'custom';
  /** Offload artwork/titles/metadata to external IMDb/Cinemeta/Wikidata instead of Jellyfin. */
  readonly resolveMetadataExternally: boolean;
  readonly regionCode: string;
}

export const DEFAULT_CINEMA_PREFERENCES: CinemaPreferences = {
  artworkLangs: [],
  audioLangs: [],
  subtitleLangs: [],
  subtitleMode: 'auto',
  resolveMetadataExternally: true,
  regionCode: 'AUTO',
};

export interface CinemaRegionInfo {
  readonly code: string;
  readonly country: string;
  readonly city?: string;
  readonly primaryChain: string;
  readonly chains: readonly string[];
  readonly itunesStorefront?: string;
  readonly showtimesBaseUrl: string;
  readonly isGlobalFallback: boolean;
}

export interface MovieEpisode {
  readonly id: string;
  readonly season: number;
  readonly episode: number;
  readonly title: string;
  readonly overview?: string;
  readonly thumbnail?: string;
  readonly released?: string;
  readonly runtimeMin?: number;
  readonly progressRatio?: number;
}

export interface MovieSeason {
  readonly season: number;
  readonly title: string;
  readonly episodes: readonly MovieEpisode[];
}

export interface MovieDownloadEntry {
  readonly id: string;
  readonly imdbId: string;
  readonly season: number;
  readonly episode: number;
  readonly title: string;
  readonly quality: string;
  readonly filePath: string;
  readonly status: 'downloading' | 'completed' | 'failed';
  readonly bytesDownloaded: number;
  readonly totalBytes: number;
  readonly error?: string | null;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface WatchProgressEntry {
  readonly imdbId: string;
  readonly season: number;
  readonly episode: number;
  readonly positionSec: number;
  readonly durationSec: number;
  readonly completionRatio: number;
  readonly lastSource: string;
  readonly selectedAudioLang?: string;
  readonly selectedSubtitleLang?: string;
  readonly updatedAtMs: number;
}

export interface MovieTrailer {
  readonly id: string;
  readonly title: string;
  readonly type: string;
  readonly youtubeId?: string;
  readonly url: string;
  readonly previewUrl?: string;
  readonly thumbnail: string;
}

export interface MovieItem {
  readonly imdbId: string;
  readonly kind: MovieKind;
  readonly title: string;
  readonly localizedTitle?: string;
  readonly year: number;
  readonly releaseDate?: string;
  readonly isUpcoming?: boolean;
  readonly runtimeMin?: number;
  readonly rating?: number;
  readonly rottenTomatoes?: number;
  readonly rottenTomatoesUrl?: string;
  readonly metacritic?: number;
  readonly genres: readonly string[];
  readonly keywords?: readonly string[];
  readonly directors: readonly string[];
  readonly cast: readonly string[];
  readonly language?: string;
  readonly synopsis: string;
  readonly poster?: string;
  readonly backdrop?: string;
  readonly logo?: string;
  readonly trailerUrl?: string;
  readonly previewVideoUrl?: string;
  readonly trailers?: readonly MovieTrailer[];
  readonly theaterChain?: string;
  readonly showtimesUrl?: string;
  readonly accentHex?: string;
  readonly availableProviders: readonly string[];
  readonly is4k?: boolean;
  readonly inWatchlist?: boolean;
  readonly seasons?: readonly MovieSeason[];
  readonly matchScore?: number;
  readonly matchReason?: string;
  readonly progress?: WatchProgressEntry;
  readonly jellyfinId?: string;
  readonly localPath?: string;
  readonly tmdbId?: number;
  readonly kinopoiskId?: number;
  readonly preferredLampaSource?: string;
  readonly preferredLampaVoice?: string;
}

export interface MovieSourceOption extends MediaStreamSource {
  readonly audioTracks: readonly MediaAudioTrack[];
  readonly subtitleTracks: readonly MediaSubtitleTrack[];
  readonly chapters?: readonly MediaChapter[];
  readonly sampleCues?: Readonly<Record<string, readonly string[]>>;
}

export interface MovieRow {
  readonly id: string;
  readonly title: string;
  readonly reason?: string;
  readonly items: readonly MovieItem[];
}

export interface MovieHomeFeed {
  readonly region?: CinemaRegionInfo;
  readonly hero?: MovieItem;
  readonly continueWatching: readonly MovieItem[];
  readonly rows: readonly MovieRow[];
  readonly items: readonly MovieItem[];
}

export interface LampaPluginConfig {
  readonly url: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly source: 'cub' | 'manual';
}

export interface PairingCode {
  readonly id: string;
  readonly code: string;
  readonly interval: number;
  readonly expiresIn: number;
  readonly qr?: string | null;
}

export interface DevicePairing {
  readonly start: (provider:'cub'|'jellyfin',serverUrl?:string,mirror?:string) => Promise<PairingCode>;
  readonly poll: (id:string) => Promise<{readonly connected:boolean; readonly interval?:number}>;
  readonly cancel: (id:string) => Promise<void>;
  readonly mirrors: () => Promise<readonly string[]>;
}

export interface MovieAccountsState {
  readonly cubMirror?: string | null;
  readonly cubFixed?: boolean;
  readonly jellyfinConnected: boolean;
  readonly jellyfinServer?: string;
  readonly jellyfinUser?: string;
  readonly cubConnected: boolean;
  readonly cubEmail?: string;
  readonly lampaPlugins: readonly LampaPluginConfig[];
  readonly localFolders: readonly string[];
}

export type RecommenderEventType =
  | 'watch_completion'
  | 'rewatch'
  | 'watchlist_add'
  | 'like'
  | 'dislike'
  | 'detail_dwell'
  | 'trailer_watch'
  | 'skip_from_row';

export interface RecommenderSignalInput {
  readonly imdbId: string;
  readonly eventType: RecommenderEventType;
  readonly value: number;
  readonly createdAtMs?: number;
}

export interface MoviesLibraryFilter {
  readonly genre: string;
  readonly year: string;
  readonly source: 'all' | MovieProviderTag;
  readonly unwatchedOnly: boolean;
  readonly fourKOnly: boolean;
}

export interface MoviesTrailerState {
  readonly item: MovieItem;
  readonly trailers: readonly MovieTrailer[];
  readonly activeTrailerId: string;
}

export interface MoviesPlaybackState {
  readonly item: MovieItem;
  readonly season?: number;
  readonly episode?: number;
  readonly episodeTitle?: string;
  readonly sources: readonly MovieSourceOption[];
  readonly activeSourceId: string;
  readonly activeAudioId?: string;
  readonly activeSubtitleId: string | null;
  readonly subtitleStyle: SubtitleStylePrefs;
  readonly playing: boolean;
  readonly time: number;
  readonly duration: number;
  readonly rate: number;
  readonly volume: number;
  readonly muted: boolean;
  readonly aspect: MediaAspectMode;
  readonly pip: boolean;
  readonly casting: boolean;
}

export interface MoviesState {
  readonly tab: MoviesNavTab;
  readonly loading: boolean;
  readonly error: string | null;
  readonly home: MovieHomeFeed;
  readonly library: readonly MovieItem[];
  readonly discover: readonly MovieItem[];
  readonly discoverGenre: string;
  readonly searchQuery: string;
  readonly searchResults: readonly MovieItem[];
  readonly filter: MoviesLibraryFilter;
  readonly selectedDetail: MovieItem | null;
  readonly detailSources: readonly MovieSourceOption[];
  readonly detailLoadingSources: boolean;
  readonly startingPlayback: boolean;
  readonly selectedSeason: number;
  readonly accounts: MovieAccountsState;
  readonly downloads: readonly MovieDownloadEntry[];
  readonly accountsOpen: boolean;
  readonly settingsOpen: boolean;
  readonly preferences: CinemaPreferences;
  readonly playback: MoviesPlaybackState | null;
  readonly activeTrailer: MoviesTrailerState | null;
  readonly likedIds: readonly string[];
  readonly dislikedIds: readonly string[];
}

export interface StreamPlaybackMetrics {
  readonly provider: string;
  readonly server?: string;
  readonly ok: boolean;
  readonly ttffMs?: number;
  readonly fps?: number;
  readonly stalled?: boolean;
}

export interface MoviesSession {
  readonly pairing?: DevicePairing;
  readonly refreshAccount: (provider:'cub'|'jellyfin')=>Promise<void>;
  readonly get: () => MoviesState;
  readonly subscribe: (fn: () => void) => () => void;
  readonly setTab: (tab: MoviesNavTab) => void;
  readonly setFilter: (patch: Partial<MoviesLibraryFilter>) => void;
  readonly setDiscoverGenre: (genre: string) => void;
  readonly setSearchQuery: (query: string) => void;
  readonly setRegion: (regionCode: string) => Promise<void>;
  readonly refresh: () => Promise<void>;
  readonly openDetail: (item: MovieItem) => Promise<void>;
  readonly closeDetail: () => void;
  readonly selectSeason: (season: number) => void;
  readonly toggleWatchlist: (imdbId: string) => Promise<void>;
  readonly rateItem: (imdbId: string, kind: 'like' | 'dislike') => Promise<void>;
  readonly startPlayback: (
    item: MovieItem,
    options?: {
      readonly sourceId?: string;
      readonly season?: number;
      readonly episode?: number;
      readonly episodeTitle?: string;
      readonly startSec?: number;
    },
  ) => Promise<void>;
  readonly closePlayback: () => void;
  readonly openTrailer: (item: MovieItem, trailerId?: string) => Promise<void>;
  readonly selectTrailer: (trailerId: string) => void;
  readonly closeTrailer: () => void;
  readonly togglePlayPause: () => void;
  readonly seekPlayback: (sec: number) => void;
  readonly updatePlaybackTime: (sec: number) => void;
  readonly setVolume: (vol: number) => void;
  readonly toggleMute: () => void;
  readonly setRate: (rate: number) => void;
  readonly setAspect: (aspect: MediaAspectMode) => void;
  readonly switchSource: (sourceId: string) => void;
  readonly selectAudioTrack: (audioId: string) => void;
  readonly selectSubtitleTrack: (subtitleId: string | null) => void;
  readonly setSubtitleStyle: (style: SubtitleStylePrefs) => void;
  readonly togglePip: () => void;
  readonly toggleCasting: () => void;
  readonly setAccountsOpen: (open: boolean) => void;
  readonly setSettingsOpen: (open: boolean) => void;
  readonly setPreferences: (patch: Partial<CinemaPreferences>) => void;
  readonly startDownload: (
    item: MovieItem,
    source?: MovieSourceOption,
    season?: number,
    episode?: number,
    options?: { readonly quality?: string; readonly voice?: string },
  ) => Promise<void>;
  readonly resolveSourcesForOption?: (
    item: MovieItem,
    override: { readonly preferredLampaSource?: string; readonly preferredLampaVoice?: string },
    season?: number,
    episode?: number,
  ) => Promise<readonly MovieSourceOption[]>;
  readonly removeDownload: (id: string) => Promise<void>;
  readonly loginJellyfin: (serverUrl: string, username: string, password: string) => Promise<void>;
  readonly logoutJellyfin: () => Promise<void>;
  readonly loginCub: (input: {
    readonly baseUrl?: string;
    readonly email?: string;
    readonly password?: string;
    readonly deviceCode?: string;
    readonly mirror?: string;
  }) => Promise<number>;
  readonly logoutCub: () => Promise<void>;
  readonly saveLampaPlugins: (plugins: readonly LampaPluginConfig[]) => Promise<void>;
  readonly saveLocalFolders: (folders: readonly string[]) => Promise<void>;
  readonly reportPlaybackMetrics: (
    metrics: Omit<StreamPlaybackMetrics, 'provider' | 'server'>,
  ) => void;
  readonly dispose: () => void;
}

export interface MovieProvider {
  readonly pairing?: DevicePairing;
  readonly syncCub?: () => Promise<{readonly accounts:MovieAccountsState; readonly pluginsOk:boolean; readonly syncedPlugins:number}>;
  readonly mode: 'native' | 'mock';
  readonly loadHome: () => Promise<MovieHomeFeed>;
  readonly loadLibrary: () => Promise<readonly MovieItem[]>;
  readonly loadDiscover: (
    kind?: 'all' | MovieKind,
    genre?: string,
  ) => Promise<readonly MovieItem[]>;
  readonly search: (query: string) => Promise<readonly MovieItem[]>;
  readonly loadDetail: (imdbId: string, kind: MovieKind, lang?: string) => Promise<MovieItem>;
  readonly setRegion?: (regionCode: string) => Promise<void>;
  readonly resolveSources: (
    item: MovieItem,
    season?: number,
    episode?: number,
  ) => Promise<readonly MovieSourceOption[]>;
  readonly updateProgress: (progress: WatchProgressEntry) => Promise<void>;
  readonly toggleWatchlist: (imdbId: string) => Promise<boolean>;
  readonly recordSignal: (signal: RecommenderSignalInput) => Promise<void>;
  readonly getAccounts: () => Promise<MovieAccountsState>;
  readonly loginJellyfin: (
    serverUrl: string,
    username: string,
    password: string,
  ) => Promise<MovieAccountsState>;
  readonly logoutJellyfin: () => Promise<MovieAccountsState>;
  readonly loginCub: (input: {
    readonly baseUrl?: string;
    readonly email?: string;
    readonly password?: string;
    readonly deviceCode?: string;
    readonly mirror?: string;
  }) => Promise<{ readonly accounts: MovieAccountsState; readonly syncedPlugins: number }>;
  readonly logoutCub: () => Promise<MovieAccountsState>;
  readonly saveLampaPlugins: (plugins: readonly LampaPluginConfig[]) => Promise<MovieAccountsState>;
  readonly saveLocalFolders: (folders: readonly string[]) => Promise<MovieAccountsState>;
  readonly controlNativePlayer?: (action: string, value?: unknown) => Promise<void>;
  readonly loadNativePlayer?: (
    url: string,
    startSec: number,
    subtitleUrl?: string,
  ) => Promise<void>;
  readonly heartbeat?: () => Promise<void>;
  readonly reportPlaybackMetrics?: (metrics: StreamPlaybackMetrics) => Promise<void>;
  readonly listDownloads?: () => Promise<readonly MovieDownloadEntry[]>;
  readonly startDownload?: (req: {
    readonly imdbId: string;
    readonly url: string;
    readonly title: string;
    readonly quality: string;
    readonly season?: number;
    readonly episode?: number;
  }) => Promise<MovieDownloadEntry>;
  readonly removeDownload?: (id: string) => Promise<void>;
  readonly dispose?: () => void;
}
