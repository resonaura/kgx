/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  MusicAlbum,
  MusicArtist,
  MusicTrack,
  ProviderStatus,
  RadioStation,
  SpotifyAccountState,
} from './types.js';

/** Offline / CORS fallback tracks for the Browser Testbench when live HTTP is blocked. */
export const FALLBACK_TRACKS: readonly MusicTrack[] = [
  {
    id: 'rsnra:track:101',
    source: 'rsnra',
    sourceId: '101',
    title: 'Midnight Glass',
    artist: 'Resonaura',
    artistId: 'rsnra:artist:resonaura',
    artistSlug: 'resonaura',
    album: 'Tahoe Reflections',
    albumId: 'rsnra:release:201',
    trackNumber: 1,
    discNumber: 1,
    durationMs: 214_000,
    qualityBadge: 'Lossless FLAC',
    sampleRateHz: 48_000,
    bitDepth: 24,
    genre: 'Electronic',
    year: 2026,
    liked: true,
    downloaded: true,
    lyricsOffsetMs: 0,
    externalUrl: 'https://rsnra.link/resonaura',
    rsnraTrackId: 101,
    rsnraReleaseId: 201,
    rsnraArtistId: 1,
  },
  {
    id: 'rsnra:track:102',
    source: 'rsnra',
    sourceId: '102',
    title: 'Pacific Drift',
    artist: 'Resonaura',
    artistId: 'rsnra:artist:resonaura',
    artistSlug: 'resonaura',
    album: 'Tahoe Reflections',
    albumId: 'rsnra:release:201',
    trackNumber: 2,
    discNumber: 1,
    durationMs: 196_000,
    qualityBadge: 'Lossless FLAC',
    sampleRateHz: 48_000,
    bitDepth: 24,
    genre: 'Ambient',
    year: 2026,
    liked: false,
    downloaded: false,
    lyricsOffsetMs: 0,
    externalUrl: 'https://rsnra.link/resonaura',
    rsnraTrackId: 102,
    rsnraReleaseId: 201,
    rsnraArtistId: 1,
  },
  {
    id: 'local:flac-01',
    source: 'local',
    sourceId: 'flac-01',
    title: 'Cedar & Rain (Studio Master)',
    artist: 'KazumiGX Sound Lab',
    artistId: 'local:artist:kazumigx',
    album: 'Coastal Sessions',
    albumId: 'local:album:coastal',
    trackNumber: 1,
    discNumber: 1,
    durationMs: 242_000,
    qualityBadge: 'Hi-Res FLAC 24-bit/96kHz',
    sampleRateHz: 96_000,
    bitDepth: 24,
    genre: 'Acoustic',
    year: 2026,
    liked: true,
    downloaded: true,
    lyricsOffsetMs: 0,
  },
  {
    id: 'subsonic:track:s1',
    source: 'subsonic',
    sourceId: 's1',
    title: 'Northern Frequencies',
    artist: 'Sora Takeda',
    artistId: 'subsonic:artist:sora',
    album: 'Sapporo Tape',
    albumId: 'subsonic:album:sapporo',
    trackNumber: 3,
    discNumber: 1,
    durationMs: 184_000,
    qualityBadge: 'ALAC',
    sampleRateHz: 44_100,
    bitDepth: 16,
    genre: 'Indie Electronic',
    year: 2025,
    liked: false,
    downloaded: false,
    lyricsOffsetMs: 0,
  },
];

export const FALLBACK_ARTISTS: readonly MusicArtist[] = [
  {
    id: 'rsnra:artist:resonaura',
    source: 'rsnra',
    sourceId: '1',
    name: 'Resonaura',
    slug: 'resonaura',
    bio: 'Independent electronic & ambient releases hosted natively on rsnra.link.',
    profileUrl: 'https://rsnra.link/resonaura',
    merchUrl: 'https://rsnra.link/resonaura',
    genres: ['Electronic', 'Ambient', 'Synthwave'],
    socialLinks: [
      { label: 'rsnra.link Profile', url: 'https://rsnra.link/resonaura', icon: 'website' },
    ],
    concerts: [],
  },
  {
    id: 'local:artist:kazumigx',
    source: 'local',
    sourceId: 'kazumigx',
    name: 'KazumiGX Sound Lab',
    genres: ['Acoustic', 'Spatial'],
    socialLinks: [],
    concerts: [],
  },
];

export const FALLBACK_RADIO: readonly RadioStation[] = [
  {
    id: 'radio:somafm-groove',
    name: 'SomaFM Groove Salad',
    streamUrl: 'https://ice2.somafm.com/groovesalad-128-mp3',
    country: 'United States',
    tags: ['ambient', 'downtempo', 'chill'],
    bitrateKbps: 128,
    codec: 'MP3',
  },
  {
    id: 'radio:somafm-defcon',
    name: 'SomaFM DEF CON Radio',
    streamUrl: 'https://ice2.somafm.com/defcon-128-mp3',
    country: 'United States',
    tags: ['electronic', 'cyberpunk', 'synth'],
    bitrateKbps: 128,
    codec: 'MP3',
  },
  {
    id: 'radio:fip',
    name: 'FIP Electro',
    streamUrl: 'https://icecast.radiofrance.fr/fipelectro-midfi.mp3',
    country: 'France',
    tags: ['electronic', 'eclectic', 'hi-fi'],
    bitrateKbps: 192,
    codec: 'MP3',
  },
];

export const DEMO_WORD_SYNCED_LRC = [
  '[00:00.50]<00:00.50>Sunlight <00:01.10>bends <00:01.60>across <00:02.20>the <00:02.60>frosted <00:03.20>glass',
  '[00:04.50]<00:04.50>Every <00:05.10>frequency <00:05.90>starts <00:06.50>to <00:06.90>glow',
  '[00:08.40]<00:08.40>Midnight <00:09.10>harmonies <00:09.90>slowly <00:10.60>drift <00:11.20>past',
  '[00:12.60]<00:12.60>Echoes <00:13.30>of <00:13.70>the <00:14.10>ocean <00:14.80>tide <00:15.40>below',
  '[00:17.20]<00:17.20>Hold <00:17.80>the <00:18.20>signal <00:18.90>in <00:19.40>crystal <00:20.10>sound',
  '[00:21.80]<00:22.40>Zero <00:23.00>loss <00:23.50>where <00:24.00>the <00:24.60>night <00:25.10>is <00:25.70>found',
].join('\n');

export function buildAlbumsFromTracks(tracks: readonly MusicTrack[]): readonly MusicAlbum[] {
  const map = new Map<string, MusicAlbum>();
  for (const t of tracks) {
    const aid = t.albumId ?? `${t.source}:album:${t.album}`;
    const prev = map.get(aid);
    if (prev) {
      map.set(aid, { ...prev, tracks: [...prev.tracks, t] });
    } else {
      map.set(aid, {
        id: aid,
        source: t.source,
        sourceId: t.sourceId,
        title: t.album || 'Singles',
        artist: t.artist,
        ...(t.artistSlug ? { artistSlug: t.artistSlug } : {}),
        releaseType: 'album',
        ...(t.year ? { releaseDate: String(t.year) } : {}),
        ...(t.artworkUrl ? { artworkUrl: t.artworkUrl } : {}),
        genres: t.genre ? [t.genre] : [],
        tracks: [t],
        ...(t.externalUrl ? { externalUrl: t.externalUrl } : {}),
      });
    }
  }
  return [...map.values()];
}

export function buildWebProviders(options: {
  readonly rsnraLive: boolean;
  readonly rsnraAccount?: string;
  readonly spotify: SpotifyAccountState;
}): readonly ProviderStatus[] {
  return [
    {
      source: 'rsnra',
      name: 'rsnra.link',
      connected: true,
      defaultPinned: true,
      ...(options.rsnraAccount ? { accountLabel: options.rsnraAccount } : {}),
      detail: options.rsnraLive
        ? 'Connected · Free streaming & My Wave'
        : 'Default streaming source',
    },
    {
      source: 'local',
      name: 'Local Library',
      connected: true,
      defaultPinned: false,
      accountLabel: 'FLAC / ALAC',
      detail: 'Hi-Res local music files',
    },
    {
      source: 'spotify',
      name: 'Spotify',
      connected: options.spotify.connected || options.spotify.byoAuthenticated,
      defaultPinned: false,
      ...(options.spotify.username ? { accountLabel: options.spotify.username } : {}),
      detail: options.spotify.detail,
    },
    {
      source: 'subsonic',
      name: 'Navidrome / Jellyfin',
      connected: false,
      defaultPinned: false,
      detail: 'Connect a home music server',
    },
    {
      source: 'ytmusic',
      name: 'YouTube Music',
      connected: true,
      defaultPinned: false,
      detail: 'Public catalog & streaming',
    },
    {
      source: 'soundcloud',
      name: 'SoundCloud & Bandcamp',
      connected: true,
      defaultPinned: false,
      detail: 'Independent artists & releases',
    },
    {
      source: 'radio',
      name: 'Internet Radio',
      connected: true,
      defaultPinned: false,
      detail: 'Global live stations',
    },
  ];
}
