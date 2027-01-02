/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { MoviesApp as CinemaApp, MoviesApp, type MoviesAppProps } from './app.js';
export { CINEMA, CINEMA as MOVIES } from './entry.js';
export { cinemaIcon, cinemaIcon as moviesIcon } from './icon.js';
export { moviesMenus as cinemaMenus, moviesMenus } from './menus.js';
export {
  fetchCinemetaCatalog,
  fetchCinemetaDetail,
  fetchCinemetaNewReleases,
  metahubBackdrop,
  metahubLogo,
  metahubPoster,
  normalizeMetahubUrl,
  parseCinemetaMeta,
  searchCinemetaCatalog,
  sortByRatingDesc,
  youtubeTrailerOf,
} from './cinemeta.js';
export { createMockMediaProvider } from './mock.js';
export {
  extractWikipediaPageImage,
  fetchWikidataRatingsBatch,
  mergeExternalRatings,
  parseWikidataRatingsBindings,
  probePosterUrl,
  resolveFallbackPoster,
  type ExternalRatings,
  type WikidataRatingBinding,
} from './ratings.js';
export {
  buildMovieEmbedding,
  cosineSimilarity,
  mmrRerank,
  rankLocalRecommendations,
  signalWeight,
} from './recommender.js';
export {
  detectCinemaRegion,
  fetchItunesPreviewUrl,
  fetchRegionalTheatricalChart,
  inferRegionFromLocale,
  resolveCinemaRegion,
  SELECTABLE_CINEMA_REGIONS,
  upgradeItunesArtwork,
} from './region.js';
export {
  buildTheatricalWindows,
  fetchUpcomingTheatricalReleases,
  fetchWikipediaReleaseCalendar,
  filterAndSortNowPlaying,
  formatEpisodeAirDate,
  formatNowPlayingBadge,
  formatShortReleaseDate,
  formatUpcomingBadge,
  isEpisodeUnreleased,
  parseWikipediaReleaseTable,
  selectUpcomingSlate,
  type ScheduledRelease,
} from './schedule.js';
export { createMoviesSession, type MoviesSession, type MoviesState } from './session.js';
export { groupSourcesForDisplay, type GroupedSourceCardItem } from './source-card.js';
export type {
  CinemaRegionInfo,
  CinemaLanguageCode,
  CinemaLanguagePref,
  CinemaPreferences,
  CinemaSubtitlePref,
  LampaPluginConfig,
  MovieAccountsState,
  MovieDownloadEntry,
  MovieEpisode,
  MovieHomeFeed,
  MovieItem,
  MovieKind,
  MovieProvider,
  MovieProviderTag,
  MovieRow,
  MovieSeason,
  MovieSourceOption,
  MoviesLibraryFilter,
  MoviesNavTab,
  MoviesPlaybackState,
  RecommenderEventType,
  RecommenderSignalInput,
  WatchProgressEntry,
} from './types.js';
