/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { DEFAULT_PALETTE } from './palette.js';
import { DEFAULT_EQ, type EqConfig, type MusicHost, type MusicState } from './types.js';

export const EMPTY_CATALOG = { tracks: [], albums: [], artists: [], playlists: [] } as const;
export const EMPTY_LYRICS = { kind: 'none', source: 'none', lines: [], offsetMs: 0 } as const;
export const EMPTY_FFT = Array.from({ length: 24 }, () => 0);

export function initialMusicState(eq: EqConfig): MusicState {
  return {
    section: 'home',
    searchQuery: '',
    searching: false,
    loading: true,
    providers: [],
    spotify: {
      connected: false,
      zeroconfActive: false,
      deviceName: 'YuzuOS Music',
      hasByoClientId: false,
      byoAuthenticated: false,
      detail: 'Sign in with Spotify or connect from your phone',
    },
    rsnraSignedIn: false,
    rsnraLive: false,
    catalog: EMPTY_CATALOG,
    searchResults: EMPTY_CATALOG,
    radioStations: [],
    radioTag: '',
    playing: false,
    buffering: false,
    currentTrack: null,
    positionMs: 0,
    durationMs: 0,
    volume: 0.85,
    muted: false,
    shuffle: false,
    repeat: 'off',
    queue: [],
    queueIndex: 0,
    history: [],
    lyrics: EMPTY_LYRICS,
    lyricsLoading: false,
    lyricsMode: 'off',
    queueOpen: false,
    eqOpen: false,
    accountsOpen: false,
    miniPlayer: false,
    eq,
    fft: EMPTY_FFT,
    palette: DEFAULT_PALETTE,
    waveMode: false,
    sinkBackend: 'pipewire',
    outputSampleRateHz: 48_000,
  };
}

export function loadSavedEq(host: MusicHost): EqConfig {
  try {
    const raw = host.store?.load();
    if (!raw) return DEFAULT_EQ;
    const parsed = JSON.parse(raw) as { readonly eq?: Partial<EqConfig> };
    if (!parsed.eq) return DEFAULT_EQ;
    return { ...DEFAULT_EQ, ...parsed.eq };
  } catch {
    return DEFAULT_EQ;
  }
}
