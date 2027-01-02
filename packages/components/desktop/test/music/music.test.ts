/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { ControlCenterStore } from '../../src/controls/store.js';
import {
  activeLyricIndex,
  fetchSyncedLyrics,
  parseLrc,
  parseTtml,
} from '../../src/programs/music/lyrics.js';
import { WebMusicBackend } from '../../src/programs/music/mock-backend.js';
import { encodeQrMatrix, qrSvgDataUri } from '../../src/programs/music/qr.js';
import { RsnraClient } from '../../src/programs/music/rsnra-client.js';
import { MusicSession } from '../../src/programs/music/session.js';
import type { MusicTrack } from '../../src/programs/music/types.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('RsnraClient (audited /Volumes/Miku/Backup/ssd/Dev/rsnra-link REST v1 contract)', () => {
  it('loads public artists + latest tracks without login and resolves /uploads assets', async () => {
    const calls: string[] = [];
    const fetchMock: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      calls.push(url);
      if (url.endsWith('/v1/artists')) {
        return jsonResponse({
          ok: true,
          data: [
            {
              id: 7,
              slug: 'resonaura',
              name: 'Resonaura',
              bio: 'Independent synth',
              avatarUrl: '/uploads/avatars/7.jpg',
              websiteUrl: 'https://shop.rsnra.link',
              socialLinks: JSON.stringify([
                { label: 'Merch Store', url: 'https://merch.rsnra.link' },
              ]),
              genres: JSON.stringify(['Electronic', 'Ambient']),
              isPublic: true,
            },
          ],
        });
      }
      if (url.includes('/v1/releases/tracks/latest')) {
        return jsonResponse({
          ok: true,
          data: [
            {
              id: 501,
              releaseId: 42,
              releaseTitle: 'Glass Horizon',
              releaseSlug: 'glass-horizon',
              artistId: 7,
              artistName: 'Resonaura',
              artistSlug: 'resonaura',
              title: 'Nocturne',
              number: 1,
              audioUrl: '/uploads/audio/501.flac',
              coverUrl: '/uploads/covers/42.png',
            },
          ],
        });
      }
      return jsonResponse({ ok: false }, 404);
    };

    const client = new RsnraClient({ fetchFn: fetchMock, sessionId: 'test-session' });
    const catalog = await client.loadCatalog();

    expect(calls).toContain('https://api.rsnra.link/v1/artists');
    expect(calls).toContain('https://api.rsnra.link/v1/releases/tracks/latest?limit=48');
    expect(catalog.artists[0]?.avatarUrl).toBe('https://api.rsnra.link/uploads/avatars/7.jpg');
    expect(catalog.artists[0]?.merchUrl).toBe('https://merch.rsnra.link');
    expect(catalog.artists[0]?.profileUrl).toBe('https://rsnra.link/resonaura');
    expect(catalog.tracks[0]?.streamUrl).toBe('https://api.rsnra.link/uploads/audio/501.flac');
    expect(catalog.tracks[0]?.qualityBadge).toBe('Lossless FLAC');
  });

  it('exchanges auth.rsnra.com OAuth code via POST /v1/auth/oauth/exchange, toggles library & posts wave/playback events', async () => {
    const requests: { url: string; method: string; body?: string }[] = [];
    const fetchMock: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      requests.push({
        url,
        method: init?.method ?? 'GET',
        ...(typeof init?.body === 'string' ? { body: init.body } : {}),
      });
      if (url.endsWith('/v1/auth/oauth/exchange')) {
        return jsonResponse({
          ok: true,
          data: {
            accessToken: 'jwt-rsnra-123',
            user: {
              id: 1,
              email: 'listener@rsnra.link',
              displayName: 'Listener',
              avatarUrl: null,
              handle: 'listener',
            },
          },
        });
      }
      if (url.endsWith('/v1/users/me')) {
        return jsonResponse({
          ok: true,
          data: {
            id: 1,
            email: 'listener@rsnra.link',
            displayName: 'Listener',
            avatarUrl: null,
            handle: 'listener',
          },
        });
      }
      if (url.endsWith('/v1/users/library')) {
        return jsonResponse({ ok: true, data: [501] });
      }
      if (url.endsWith('/v1/users/library/501')) {
        return jsonResponse({ ok: true, data: { saved: false } });
      }
      if (url.endsWith('/v1/wave/next')) {
        return jsonResponse({
          ok: true,
          data: {
            id: 502,
            releaseId: 42,
            releaseTitle: 'Glass Horizon',
            releaseSlug: 'glass-horizon',
            artistId: 7,
            artistName: 'Resonaura',
            artistSlug: 'resonaura',
            title: 'Drift',
            number: 2,
            audioUrl: '/uploads/audio/502.mp3',
            coverUrl: null,
          },
        });
      }
      return jsonResponse({ ok: true, data: {} });
    };

    const client = new RsnraClient({ fetchFn: fetchMock, sessionId: 'sess-wave' });
    expect(client.authorizeUrl('http://127.0.0.1:43822/callback', 'st1')).toContain(
      'https://auth.rsnra.com/oauth/authorize?client_id=rsnra-link',
    );
    const user = await client.exchangeOAuthCode('code-xyz', 'http://127.0.0.1:43822/callback');
    expect(user.displayName).toBe('Listener');
    expect(await client.toggleSavedTrack(501)).toBe(false);
    const wave = await client.nextWaveTrack(501, 'completed');
    expect(wave?.title).toBe('Drift');
    await client.reportPlay(wave!, 12_000);
    expect(requests.some((r) => r.url.endsWith('/v1/playback/events') && r.method === 'POST')).toBe(
      true,
    );
    expect(
      requests.some((r) => r.url.endsWith('/v1/releases/tracks/502/click') && r.method === 'POST'),
    ).toBe(true);
  });

  it('signs in directly via Email + Password (auth-api.rsnra.com -> oauth/authorize -> rsnra-link exchange) and supports Studio CORS proxy', async () => {
    const urls: string[] = [];
    const fetchMock: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      urls.push(url);
      if (url.includes(encodeURIComponent('https://auth-api.rsnra.com/v1/auth/login'))) {
        return jsonResponse({
          accessToken: 'auth-jwt',
          user: {
            id: 1,
            email: 'user@example.com',
            displayName: 'Alex',
            avatarUrl: null,
            handle: 'alex',
          },
        });
      }
      if (url.includes(encodeURIComponent('https://auth-api.rsnra.com/v1/oauth/authorize'))) {
        expect(init?.headers).toEqual(
          expect.objectContaining({ Authorization: 'Bearer auth-jwt' }),
        );
        return jsonResponse({
          code: 'auth-code-1',
          redirectUri: 'https://rsnra.link/auth/callback',
        });
      }
      if (url.includes(encodeURIComponent('https://api.rsnra.link/v1/auth/oauth/exchange'))) {
        return jsonResponse({
          ok: true,
          data: {
            accessToken: 'rsnra-jwt',
            user: {
              id: 1,
              email: 'user@example.com',
              displayName: 'Alex',
              avatarUrl: null,
              handle: 'alex',
            },
          },
        });
      }
      return jsonResponse({ ok: true, data: [] });
    };

    const client = new RsnraClient({ fetchFn: fetchMock, useProxy: true });
    const profile = await client.loginWithPassword('user@example.com', 'secret123');
    expect(profile.displayName).toBe('Alex');
    expect(client.signedIn).toBe(true);
    expect(urls[0]).toMatch(/^\/__kgx_proxy\?url=/);
    expect(client.resolveAsset('/uploads/audio/track.mp3')).toBe(
      `/__kgx_proxy?url=${encodeURIComponent('https://api.rsnra.link/uploads/audio/track.mp3')}`,
    );
  });

  it('encodes valid scannable QR code SVG data URIs locally without external services', () => {
    const matrix = encodeQrMatrix('https://auth.rsnra.com/oauth/authorize?client_id=rsnra-link');
    const n = matrix.length;
    expect(n).toBeGreaterThanOrEqual(21);
    expect(matrix[0]?.[0]).toBe(true);
    expect(matrix[0]?.[6]).toBe(true);
    expect(matrix[0]?.[n - 1]).toBe(true);
    expect(matrix[n - 1]?.[0]).toBe(true);
    const svgUri = qrSvgDataUri('https://open.spotify.com/');
    expect(svgUri.startsWith('data:image/svg+xml;utf8,')).toBe(true);
    expect(decodeURIComponent(svgUri)).toContain('<svg');
  });
});

describe('Synced Karaoke Lyrics (LRC + word-synced TTML + keyless APIs)', () => {
  it('parses enhanced word-synced LRC and TTML and resolves active line index', () => {
    const lrc = parseLrc(
      '[00:01.00]<00:01.00>Hello <00:01.80>world\n[00:05.50]<00:05.50>Second <00:06.10>line',
    );
    expect(lrc).toHaveLength(2);
    expect(lrc[0]?.words).toHaveLength(2);
    expect(activeLyricIndex(lrc, 1200)).toBe(0);
    expect(activeLyricIndex(lrc, 6000)).toBe(1);

    const ttml = parseTtml(
      `<tt><body><div><p begin="00:02.000" end="00:04.000"><span begin="00:02.000" end="00:02.800">Glass</span><span begin="00:02.900" end="00:03.900">Waves</span></p></div></body></tt>`,
    );
    expect(ttml).toHaveLength(1);
    expect(ttml[0]?.words.map((w) => w.text)).toEqual(['Glass', 'Waves']);
  });

  it('prefers rsnra.link /v1/lyrics and falls back to Clashgram TTML and LRCLIB', async () => {
    const track: MusicTrack = {
      id: 'local:1',
      source: 'local',
      sourceId: '1',
      title: 'Midnight Glass',
      artist: 'Resonaura',
      album: 'Tahoe',
      trackNumber: 1,
      discNumber: 1,
      durationMs: 214_000,
      liked: false,
      downloaded: true,
      lyricsOffsetMs: 0,
    };
    const fetchMock: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('clashgram.org')) {
        return jsonResponse({
          ttml: '<p begin="00:01.000" end="00:03.000"><span begin="00:01.000" end="00:02.000">Hi</span></p>',
        });
      }
      return jsonResponse({}, 404);
    };
    const doc = await fetchSyncedLyrics(track, { fetchFn: fetchMock });
    expect(doc.kind).toBe('word-synced');
    expect(doc.source).toBe('clashgram');
    expect(doc.lines[0]?.words[0]?.text).toBe('Hi');
  });
});

describe('MusicSession + Control Center Now Playing Integration', () => {
  it('connects rsnra.link by default, supports cross-source playlists, 10-band EQ & Now Playing controls', async () => {
    const failingFetch: typeof fetch = async () => {
      throw new Error('offline');
    };
    const backend = new WebMusicBackend({ fetchFn: failingFetch });
    const cc = new ControlCenterStore();
    let releaseExternal: (() => void) | null = null;

    const session = new MusicSession(backend, {
      nowPlaying: {
        publish: (np) => {
          releaseExternal = cc.setExternalNowPlaying(np, {
            togglePlayPause: () => void session.togglePlayPause(),
            next: () => void session.next(),
            previous: () => void session.previous(),
          });
        },
        bindControls: () => () => releaseExternal?.(),
      },
    });

    await session.refresh();
    const initial = session.state.state();
    expect(initial.providers[0]?.source).toBe('rsnra');
    expect(initial.providers[0]?.defaultPinned).toBe(true);
    expect(initial.providers[0]?.connected).toBe(true);

    // Cross-source playlist mixing rsnra.link + Local FLAC + Spotify
    await session.createPlaylist('Mixed Lossless');
    const created = session.state.state().catalog.playlists[0]!;
    const spotifyTrack: MusicTrack = {
      id: 'spotify:track:abc',
      source: 'spotify',
      sourceId: 'abc',
      title: 'Connect Track',
      artist: 'Demo Artist',
      album: 'Connect',
      trackNumber: 1,
      discNumber: 1,
      durationMs: 200_000,
      liked: false,
      downloaded: false,
      lyricsOffsetMs: 0,
    };
    await session.addToPlaylist(created.id, initial.catalog.tracks[0]!);
    await session.addToPlaylist(created.id, spotifyTrack);
    const updatedPl = session.state.state().catalog.playlists.find((p) => p.id === created.id)!;
    expect(updatedPl.tracks.map((t) => t.source)).toEqual(['rsnra', 'spotify']);

    // 10-band EQ presets & custom band adjustment
    session.applyEqPreset('electronic');
    expect(session.state.state().eq.enabled).toBe(true);
    expect(session.state.state().eq.gainsDb[0]).toBeGreaterThan(0);
    session.setEqBand(4, 6.5);
    expect(session.state.state().eq.preset).toBe('custom');
    expect(session.state.state().eq.gainsDb[4]).toBe(6.5);

    // Play track and verify Control Center Now Playing receives live metadata & forwards actions
    const toggleSpy = vi.spyOn(session, 'togglePlayPause');
    await session.playTrack(initial.catalog.tracks[0]!, initial.catalog.tracks);
    expect(cc.state().nowPlaying.title).toBe(initial.catalog.tracks[0]?.title);
    expect(cc.state().nowPlaying.source).toBe('rsnra');
    cc.toggleNowPlaying();
    expect(toggleSpy).toHaveBeenCalledTimes(1);

    session.dispose();
  });
});
