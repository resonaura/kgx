/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { MusicApp } from './app.js';
export { MUSIC } from './entry.js';
export { musicIcon } from './icon.js';
export { fetchSyncedLyrics, parseLrc, parseTimestampMs, parseTtml } from './lyrics.js';
export { musicMenus } from './menus.js';
export { WebMusicBackend } from './mock-backend.js';
export { DEFAULT_PALETTE, extractArtworkPalette, paletteFromSeed } from './palette.js';
export { encodeQrMatrix, qrSvgDataUri } from './qr.js';
export {
  RSNRA_API_BASE,
  RSNRA_AUTH_API_BASE,
  RSNRA_AUTH_BASE,
  RSNRA_CALLBACK_URI,
  RSNRA_OAUTH_CLIENT_ID,
  RSNRA_WEB_BASE,
  RsnraClient,
  type RsnraUserProfile,
} from './rsnra-client.js';
export { MusicSession } from './session.js';
export {
  DEFAULT_EQ,
  EQ_FREQUENCIES,
  EQ_PRESETS,
  type ArtworkPalette,
  type EqConfig,
  type EqPresetId,
  type LyricLine,
  type LyricsDocument,
  type LyricWord,
  type MusicAlbum,
  type MusicArtist,
  type MusicBackend,
  type MusicBackendEvent,
  type MusicCatalog,
  type MusicConcert,
  type MusicHost,
  type MusicNavSection,
  type MusicPlaylist,
  type MusicSocialLink,
  type MusicSourceId,
  type MusicState,
  type MusicTrack,
  type NowPlayingBridge,
  type ProviderStatus,
  type RadioStation,
  type RepeatMode,
  type SpotifyAccountState,
} from './types.js';
export { WebMusicAudioEngine } from './web-audio.js';
