/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { formatMediaTime } from '@kgx/shell';
import {
  APP_ART,
  createMockMediaProvider,
  createMoviesSession,
  extractWikipediaPageImage,
  filterAndSortNowPlaying,
  formatEpisodeAirDate,
  formatNowPlayingBadge,
  formatShortReleaseDate,
  formatUpcomingBadge,
  groupSourcesForDisplay,
  isEpisodeUnreleased,
  MOVIES,
  moviesMenus,
  parseCinemetaMeta,
  parseWikidataRatingsBindings,
  parseWikipediaReleaseTable,
  PROGRAMS,
  rankLocalRecommendations,
  resolveCinemaRegion,
  selectUpcomingSlate,
  sortByRatingDesc,
  upgradeItunesArtwork,
  type MovieItem,
  type MovieProvider,
  type MovieSourceOption,
} from '../../src/programs/index.js';
import { computeTopLuminance, topToneFromLuminance } from '../../src/programs/movies/ratings.js';
import { displayMovieSynopsis, displayMovieTitle, preferredArtworkUrl } from '../../src/programs/movies/cards.js';
import { matchingAudioId, matchingSubtitleId } from '../../src/programs/movies/source-card.js';

function makeItem(
  imdbId: string,
  title: string,
  genres: readonly string[],
  director: string,
  rating: number,
  runtimeMin: number,
): MovieItem {
  return {
    imdbId,
    kind: 'movie',
    title,
    year: 2024,
    runtimeMin,
    rating,
    genres,
    keywords: ['space', 'desert', 'future'],
    directors: [director],
    cast: ['Actor One'],
    language: 'en',
    synopsis: 'An atmospheric sci-fi voyage across distant worlds.',
    availableProviders: [],
  };
}

describe('Cinema & Unified Media Player', () => {
  it('registers Cinema in PROGRAMS with a Liquid Glass curved-screen icon and native menus', () => {
    expect(PROGRAMS.some((p) => p.id === 'cinema')).toBe(true);
    expect(MOVIES.name).toBe('Cinema');
    expect(MOVIES.ownTitle).toBe(52);
    const icon = APP_ART['cinema'];
    expect(icon).toBeDefined();
    expect(icon?.groups.some((g) => Boolean(g.glass))).toBe(true);

    const session = createMoviesSession(createMockMediaProvider({ liveMetadata: false }));
    const menus = moviesMenus(session);
    expect(menus.length).toBeGreaterThanOrEqual(3);
    session.dispose();
  });

  it('formats media timestamps cleanly for short and feature-length durations', () => {
    expect(formatMediaTime(0)).toBe('0:00');
    expect(formatMediaTime(65)).toBe('1:05');
    expect(formatMediaTime(3661)).toBe('1:01:01');
    expect(formatMediaTime(-5)).toBe('0:00');
  });

  it('ranks personalized recommendations with recency decay, early-drop penalty, and MMR diversity', () => {
    const now = 1_750_000_000_000;
    const catalog = [
      makeItem('tt1', 'Dune: Part Two', ['Sci-Fi', 'Adventure'], 'Denis Villeneuve', 8.6, 166),
      makeItem('tt2', 'Arrival', ['Sci-Fi', 'Drama'], 'Denis Villeneuve', 7.9, 116),
      makeItem('tt3', 'Blade Runner 2049', ['Sci-Fi', 'Thriller'], 'Denis Villeneuve', 8.0, 164),
      makeItem('tt4', 'Ex Machina', ['Sci-Fi', 'Thriller'], 'Alex Garland', 7.7, 108),
      makeItem('tt5', 'Slapstick Romcom', ['Comedy'], 'Comedy Director', 6.1, 88),
    ];

    const { ranked, rows } = rankLocalRecommendations(
      catalog,
      [
        { imdbId: 'tt1', eventType: 'watch_completion', value: 0.95, createdAtMs: now - 3_600_000 },
        { imdbId: 'tt5', eventType: 'watch_completion', value: 0.08, createdAtMs: now - 7_200_000 },
      ],
      { nowMs: now, hour: 21, isWeekend: true },
    );

    expect(ranked[ranked.length - 1]?.imdbId).toBe('tt5');
    expect(rows.some((r) => r.title === 'Because You Watched Dune: Part Two')).toBe(true);
    const top3 = rows[0]?.items.slice(0, 3) ?? [];
    expect(top3.some((it) => it.directors[0] !== 'Denis Villeneuve')).toBe(true);
  });

  it('keeps browser demo mode honest with zero fabricated connectors and playable official trailers', async () => {
    const provider = createMockMediaProvider({ liveMetadata: false });
    const session = createMoviesSession(provider);
    await session.refresh();
    const st = session.get();

    // Zero fake accounts, zero fake continue watching, zero fake sources
    expect(st.accounts.jellyfinConnected).toBe(false);
    expect(st.accounts.cubConnected).toBe(false);
    expect(st.accounts.lampaPlugins).toEqual([]);
    expect(st.accounts.localFolders).toEqual([]);
    expect(st.home.continueWatching).toEqual([]);
    expect(st.home.hero).toBeDefined();
    expect(st.home.hero?.trailerUrl).toContain('youtube.com/watch?v=');

    for (const item of st.home.items) {
      expect(item.availableProviders).toEqual([]);
      expect(item.poster).toContain('live.metahub.space/poster/medium/');
      expect(item.poster).not.toContain('images.metahub.space');
      expect(item.backdrop).toContain('live.metahub.space/background/large/');
    }

    // Open official trailer player
    await session.openTrailer(st.home.hero!);
    expect(session.get().activeTrailer).not.toBeNull();
    expect(session.get().activeTrailer?.trailers[0]?.url).toContain('youtube.com/watch?v=');
    session.closeTrailer();
    expect(session.get().activeTrailer).toBeNull();
    session.dispose();
  });

  it('preserves playback timestamp when switching connected sources mid-playback', async () => {
    const base = createMockMediaProvider({ liveMetadata: false });
    const twoSources: readonly MovieSourceOption[] = [
      {
        id: 'src-local',
        label: 'Local File',
        provider: 'local',
        quality: '4K',
        url: 'file:///movies/dune.mkv',
        audioTracks: [{ id: 'a1', label: 'Original EN', language: 'en' }],
        subtitleTracks: [{ id: 's1', label: 'English', language: 'en' }],
      },
      {
        id: 'src-jf',
        label: 'Jellyfin',
        provider: 'jellyfin',
        quality: '1080p',
        url: 'http://nas.local:8096/stream',
        audioTracks: [
          { id: 'a1', label: 'Original EN', language: 'en' },
          { id: 'a2', label: 'Ukrainian Dub', language: 'uk' },
        ],
        subtitleTracks: [{ id: 's1', label: 'English', language: 'en' }],
      },
    ];
    const provider: MovieProvider = {
      ...base,
      resolveSources: async () => twoSources,
    };

    const session = createMoviesSession(provider);
    await session.refresh();
    const dune = session.get().home.items[0]!;
    await session.startPlayback(dune, { startSec: 412 });
    expect(session.get().playback?.time).toBe(412);

    session.switchSource('src-jf');
    expect(session.get().playback?.activeSourceId).toBe('src-jf');
    expect(session.get().playback?.time).toBe(412);
    session.selectAudioTrack('a2');
    expect(session.get().playback?.activeAudioId).toBe('a2');
    session.setSubtitleStyle({ fontSize: 24, opacity: 0.85, offsetSec: -0.5 });
    expect(session.get().playback?.subtitleStyle.fontSize).toBe(24);

    session.closePlayback();
    expect(session.get().playback).toBeNull();
    session.dispose();
  });

  it('parses live Cinemeta metadata with CORS-safe live.metahub.space artwork and trailers', () => {
    const parsed = parseCinemetaMeta(
      {
        imdb_id: 'tt36408401',
        type: 'movie',
        name: 'The Further Mis-Adventures of Cliff Booth',
        releaseInfo: '2026',
        runtime: '143 min',
        imdbRating: '7.7',
        genre: ['Action', 'Comedy'],
        director: ['David Fincher'],
        cast: ['Brad Pitt'],
        poster: 'https://images.metahub.space/poster/small/tt36408401/img',
        background: 'https://images.metahub.space/background/small/tt36408401/img',
        trailers: [{ source: 'fJH-wfSXnWg', type: 'Trailer' }],
      },
      'movie',
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.poster).toBe('https://live.metahub.space/poster/medium/tt36408401/img');
    expect(parsed?.backdrop).toBe('https://live.metahub.space/background/large/tt36408401/img');
    expect(parsed?.logo).toBe('https://live.metahub.space/logo/medium/tt36408401/img');
    expect(parsed?.trailerUrl).toBe('https://www.youtube.com/watch?v=fJH-wfSXnWg');
    expect(parsed?.trailers?.[0]?.thumbnail).toBe(
      'https://i.ytimg.com/vi/fJH-wfSXnWg/hqdefault.jpg',
    );
    expect(parsed?.availableProviders).toEqual([]);
  });

  it('resolves regional cinema chains with global fallback and switches regions live', async () => {
    expect(resolveCinemaRegion('CA', 'Victoria').primaryChain).toBe('Cineplex');
    expect(resolveCinemaRegion('US').primaryChain).toBe('AMC Theatres');
    expect(resolveCinemaRegion('UA', 'Kyiv').primaryChain).toBe('Multiplex');
    expect(resolveCinemaRegion('DE').primaryChain).toBe('Kinowelt');
    expect(resolveCinemaRegion('GB').primaryChain).toBe('ODEON');
    expect(resolveCinemaRegion('FR').primaryChain).toBe('Pathé');
    expect(resolveCinemaRegion('ZZ').isGlobalFallback).toBe(true);
    expect(resolveCinemaRegion('ZZ').code).toBe('GLOBAL');

    expect(
      upgradeItunesArtwork('https://is1-ssl.mzstatic.com/image/thumb/x/cover.png/115x170bb.png'),
    ).toBe('https://is1-ssl.mzstatic.com/image/thumb/x/cover.png/600x900bb.jpg');

    const session = createMoviesSession(
      createMockMediaProvider({ liveMetadata: false, regionCode: 'CA' }),
    );
    await session.refresh();
    expect(session.get().home.region?.primaryChain).toBe('Cineplex');
    expect(session.get().home.rows[0]?.reason).toContain('Cineplex');

    await session.setRegion('UA');
    expect(session.get().home.region?.primaryChain).toBe('Multiplex');
    expect(session.get().home.rows[0]?.reason).toContain('Multiplex');
    session.dispose();
  });

  it('parses Rotten Tomatoes Tomatometer, Metascore, and IMDb ratings from Wikidata bindings', () => {
    const ratings = parseWikidataRatingsBindings([
      {
        imdb: { value: 'tt15239678' },
        rtSlug: { value: 'm/dune_part_two' },
        score: { value: '92%' },
        methodLabel: { value: 'Tomatometer score' },
      },
      {
        imdb: { value: 'tt15239678' },
        rtSlug: { value: 'm/dune_part_two' },
        score: { value: '79/100' },
        methodLabel: { value: 'Metascore' },
      },
      {
        imdb: { value: 'tt15239678' },
        score: { value: '8.4/10' },
        methodLabel: { value: 'weighted average' },
      },
      {
        imdb: { value: 'tt0099785' },
        rtSlug: { value: 'm/home_alone' },
        score: { value: '6.6/10' },
        methodLabel: { value: 'Rotten Tomatoes average of rated reviews' },
      },
    ]);

    expect(ratings.get('tt15239678')).toEqual({
      rottenTomatoes: 92,
      rottenTomatoesUrl: 'https://www.rottentomatoes.com/m/dune_part_two',
      metacritic: 79,
      imdb: 8.4,
    });
    expect(ratings.get('tt0099785')?.rottenTomatoes).toBe(66);
  });

  it('filters In Theaters to fresh releases newest-first and sorts Coming Soon soonest-first across 12 months', () => {
    const nowMs = Date.parse('2027-01-01T12:00:00Z');
    const nowPlaying = filterAndSortNowPlaying(
      [
        {
          ...makeItem('tt-old', 'When Harry Met Sally', ['Comedy'], 'Rob Reiner', 7.7, 96),
          releaseDate: '1989-07-21',
        },
        {
          ...makeItem('tt-2024', 'Dune: Part Two', ['Sci-Fi'], 'Denis Villeneuve', 8.5, 166),
          releaseDate: '2024-03-01',
        },
        {
          ...makeItem('tt-future', 'Future Epic', ['Sci-Fi'], 'Director', 0, 120),
          releaseDate: '2027-04-30',
        },
        {
          ...makeItem('tt-dec18', 'Dune: Part Three', ['Sci-Fi'], 'Denis Villeneuve', 7.9, 150),
          releaseDate: '2026-12-18',
        },
        {
          ...makeItem('tt-dec25', 'Werwulf', ['Horror'], 'Robert Eggers', 7.6, 125),
          releaseDate: '2026-12-25',
        },
        { ...makeItem('tt-nodate', 'Undated Movie', ['Drama'], 'Director', 7.0, 100) },
      ],
      nowMs,
      75,
    );

    expect(nowPlaying.map((m) => m.imdbId)).toEqual(['tt-dec25', 'tt-dec18']);
    expect(formatNowPlayingBadge('2026-12-25', nowMs)).toBe('Since Dec 25 2026');
    expect(formatUpcomingBadge('2027-01-02', nowMs)).toBe('Tomorrow');
    expect(formatUpcomingBadge('2027-01-06', nowMs)).toBe('In 5d');
    expect(formatUpcomingBadge('2027-01-22', nowMs)).toBe('In 3w');
    expect(formatUpcomingBadge('2027-05-05', nowMs)).toBe('May 2027');
    expect(formatShortReleaseDate('2027-04-30', nowMs)).toBe('Apr 30');

    const parsedWiki = parseWikipediaReleaseTable(
      `
|-
! data-sort-value="01" | JANUARY
| style="text-align:center;" | '''1'''
| ''[[Pendulum]]'' || [[Vertical]] || Director
|-
| style="text-align:center;" | '''15'''
| ''[[The Take]]'' || [[Sony Pictures]] || Director
|-
! data-sort-value="05" | MAY
| style="text-align:center;" | '''5'''
| ''[[Voltron]]'' || [[Amazon MGM Studios]] || Director
|-
! data-sort-value="11" | NOVEMBER
| style="text-align:center;" | '''5'''
| ''[[Netflix Original]]'' || [[Netflix]] || Director
|-
! data-sort-value="12" | DECEMBER
| style="text-align:center;" | '''17'''
| ''[[Avengers: Secret Wars]]'' || [[Marvel Studios]] || Director
`,
      2027,
    );
    expect(parsedWiki.find((r) => r.title === 'Netflix Original')?.isMajorTheatrical).toBe(false);
    expect(parsedWiki.find((r) => r.title === 'Avengers: Secret Wars')?.isMajorTheatrical).toBe(
      true,
    );

    const slate = selectUpcomingSlate(parsedWiki, nowMs, 10);
    expect(slate.map((s) => s.title)).toEqual([
      'The Take',
      'Voltron',
      'Netflix Original',
      'Avengers: Secret Wars',
    ]);
  });

  it('strips thumbnails for unreleased episodes and formats air dates cleanly', () => {
    const futureIso = '2099-05-15T04:00:00.000Z';
    const pastIso = '2020-01-10T04:00:00.000Z';
    const parsed = parseCinemetaMeta(
      {
        imdb_id: 'tt13918446',
        type: 'series',
        name: 'Harry Potter',
        videos: [
          {
            season: 1,
            episode: 1,
            name: 'The Boy Who Lived',
            released: pastIso,
            thumbnail: 'https://episodes.metahub.space/tt13918446/1/1/w780.jpg',
          },
          {
            season: 1,
            episode: 4,
            name: 'Halloween',
            firstAired: futureIso,
            thumbnail: 'https://episodes.metahub.space/tt13918446/1/4/w780.jpg',
          },
        ],
      },
      'series',
    );
    const eps = parsed?.seasons?.[0]?.episodes ?? [];
    expect(eps[0]?.thumbnail).toBe('https://episodes.metahub.space/tt13918446/1/1/w780.jpg');
    expect(eps[1]?.thumbnail).toBeUndefined();
    expect(eps[1]?.released).toBe(futureIso);

    const nowMs = Date.parse('2027-01-01T12:00:00Z');
    expect(isEpisodeUnreleased('2027-01-11T04:00:00.000Z', nowMs)).toBe(true);
    expect(isEpisodeUnreleased('2026-12-26T04:00:00.000Z', nowMs)).toBe(false);
    expect(formatEpisodeAirDate('2027-01-11T04:00:00.000Z', nowMs)).toBe('Jan 11');
  });

  it('extracts clean Wikipedia fallback poster URLs without query strings', () => {
    expect(
      extractWikipediaPageImage({
        query: {
          pages: {
            '123': {
              title: 'Ice Age: Boiling Point',
              thumbnail: {
                source:
                  'https://upload.wikimedia.org/wikipedia/en/7/7c/Ice_Age_Boiling_Point_film_poster.png?utm_source=en.wikipedia.org',
              },
            },
          },
        },
      }),
    ).toBe('https://upload.wikimedia.org/wikipedia/en/7/7c/Ice_Age_Boiling_Point_film_poster.png');

    expect(
      extractWikipediaPageImage({ query: { pages: { '456': { title: 'Subversion' } } } }),
    ).toBeUndefined();
  });

  it('sorts search results by highest rating first with unrated items last', () => {
    const sorted = sortByRatingDesc([
      {
        ...makeItem('tt-unrated', 'Unrated 2026', ['Drama'], 'Dir', 0, 100),
        rating: undefined,
        year: 2026,
      },
      { ...makeItem('tt-mid', 'Mid Film', ['Drama'], 'Dir', 6.4, 100), year: 2025 },
      { ...makeItem('tt-top', 'Top Film', ['Sci-Fi'], 'Dir', 9.1, 120), year: 2020 },
      { ...makeItem('tt-high', 'High Film', ['Drama'], 'Dir', 8.3, 110), year: 2024 },
      { ...makeItem('tt-high-old', 'High Old', ['Drama'], 'Dir', 8.3, 110), year: 2018 },
    ]);
    expect(sorted.map((i) => i.imdbId)).toEqual([
      'tt-top',
      'tt-high',
      'tt-high-old',
      'tt-mid',
      'tt-unrated',
    ]);
  });

  it('switches adaptive header tone from sampled upper backdrop luminance using the menubar threshold', () => {
    const w = 10;
    const h = 10;
    const brightTop = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        // Left 20% dark scrim should not bias tabs; top right/center is bright.
        const v = y === 0 && x >= 2 ? 235 : 15;
        brightTop[i] = v;
        brightTop[i + 1] = v;
        brightTop[i + 2] = v;
        brightTop[i + 3] = 255;
      }
    }
    const lumBright = computeTopLuminance(brightTop, w, h, 0.14);
    expect(lumBright).toBeGreaterThan(200);
    expect(topToneFromLuminance(lumBright)).toBe('light');

    const darkTop = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = (y * w + x) * 4;
        const v = y === 0 ? 22 : 240;
        darkTop[i] = v;
        darkTop[i + 1] = v;
        darkTop[i + 2] = v;
        darkTop[i + 3] = 255;
      }
    }
    const lumDark = computeTopLuminance(darkTop, w, h, 0.14);
    expect(lumDark).toBeLessThan(40);
    expect(topToneFromLuminance(lumDark)).toBe('dark');
    expect(topToneFromLuminance(140)).toBe('dark');
    expect(topToneFromLuminance(141)).toBe('light');

    // Warm mid-bright haze (180) becomes dark once the hero horizontal scrim is composited
    const warmHaze = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h * 4; i += 4) {
      warmHaze[i] = 195;
      warmHaze[i + 1] = 175;
      warmHaze[i + 2] = 140;
      warmHaze[i + 3] = 255;
    }
    expect(topToneFromLuminance(computeTopLuminance(warmHaze, w, h, 0.14))).toBe('light');
    expect(
      topToneFromLuminance(
        computeTopLuminance(warmHaze, w, h, 0.14, { heroScrim: true, xStart: 0.3, xEnd: 0.7 }),
      ),
    ).toBe('dark');

    // Pure white sky under the centered tabs still reads as light
    const pureWhite = new Uint8Array(w * h * 4).fill(255);
    expect(
      topToneFromLuminance(
        computeTopLuminance(pureWhite, w, h, 0.14, { heroScrim: true, xStart: 0.3, xEnd: 0.7 }),
      ),
    ).toBe('light');
  });

  it('groups multi-quality online variants per provider and switches voices/providers preserving position and subtitles', async () => {
    const base = createMockMediaProvider({ liveMetadata: false });
    const loaded: { url: string; startSec: number; subtitleUrl?: string }[] = [];
    const resolveCalls: { source?: string; voice?: string }[] = [];

    const initialSources: readonly MovieSourceOption[] = [
      {
        id: 'online-0',
        label: 'Dub A',
        provider: 'lampa',
        server: 'Provider One',
        quality: '2160p',
        url: 'https://cdn.example/p1-2160.m3u8',
        audioTracks: [
          { id: 'a1', label: 'Dub A', language: 'ru' },
          { id: 'a2', label: 'Original', language: 'en' },
        ],
        subtitleTracks: [
          { id: 's1', label: 'English', language: 'en', url: 'https://cdn.example/en.vtt' },
        ],
      },
      {
        id: 'online-1',
        label: 'Dub A',
        provider: 'lampa',
        server: 'Provider One',
        quality: '1080p',
        url: 'https://cdn.example/p1-1080.m3u8',
        audioTracks: [
          { id: 'a1', label: 'Dub A', language: 'ru' },
          { id: 'a2', label: 'Original', language: 'en' },
        ],
        subtitleTracks: [
          { id: 's1', label: 'English', language: 'en', url: 'https://cdn.example/en.vtt' },
        ],
      },
      {
        id: 'online-provider-1',
        label: 'Provider Two',
        provider: 'lampa',
        server: 'Provider Two',
        quality: 'Auto',
        url: '',
        detail: 'Select to load streams',
        audioTracks: [],
        subtitleTracks: [],
      },
    ];

    const grouped = groupSourcesForDisplay(initialSources);
    expect(grouped).toHaveLength(2);
    expect(grouped[0]?.title).toBe('Provider One');
    expect(grouped[0]?.qualityBadge).toBe('4K');
    expect(grouped[0]?.detail).toBe('2160p · 1080p');
    expect(grouped[1]?.title).toBe('Provider Two');

    const provider: MovieProvider = {
      ...base,
      resolveSources: async (item) => {
        resolveCalls.push({ source: item.preferredLampaSource, voice: item.preferredLampaVoice });
        if (item.preferredLampaVoice === 'Original') {
          return [
            {
              id: 'orig-2160',
              label: 'Original',
              provider: 'lampa',
              server: 'Provider One',
              quality: '2160p',
              url: 'https://cdn.example/p1-orig-2160.m3u8',
              audioTracks: [
                { id: 'a1', label: 'Dub A', language: 'ru' },
                { id: 'a2', label: 'Original', language: 'en' },
              ],
              subtitleTracks: [
                { id: 's1', label: 'English', language: 'en', url: 'https://cdn.example/en.vtt' },
              ],
            },
          ];
        }
        if (item.preferredLampaSource === 'Provider Two') {
          return [
            {
              id: 'p2-1080',
              label: 'Original',
              provider: 'lampa',
              server: 'Provider Two',
              quality: '1080p',
              url: 'https://cdn.example/p2-1080.m3u8',
              audioTracks: [{ id: 'p2-a1', label: 'Original', language: 'en' }],
              subtitleTracks: [
                { id: 'p2-s1', label: 'English', language: 'en', url: 'https://cdn.example/p2-en.vtt' },
              ],
            },
          ];
        }
        return initialSources;
      },
      loadNativePlayer: async (url, startSec, subtitleUrl) => {
        loaded.push({ url, startSec, subtitleUrl });
      },
    };

    const session = createMoviesSession(provider);
    const film = makeItem('tt22084616', 'Spider-Man: Brand New Day', ['Action'], 'Destin Daniel Cretton', 8.2, 145);
    await session.startPlayback(film);
    session.seekPlayback(420);

    // Switch quality instantaneously preserving position & subtitles
    session.switchSource('online-1');
    expect(loaded.at(-1)).toEqual({
      url: 'https://cdn.example/p1-1080.m3u8',
      startSec: 420,
      subtitleUrl: 'https://cdn.example/en.vtt',
    });

    // Switch voice mid-playback preserving position & subtitles
    session.selectAudioTrack('a2');
    await new Promise((r) => setTimeout(r, 20));
    expect(resolveCalls.at(-1)).toEqual({ source: 'Provider One', voice: 'Original' });
    expect(loaded.at(-1)).toEqual({
      url: 'https://cdn.example/p1-orig-2160.m3u8',
      startSec: 420,
      subtitleUrl: 'https://cdn.example/en.vtt',
    });

    // Switch to another discovered online provider preserving position
    session.switchSource('online-provider-1');
    await new Promise((r) => setTimeout(r, 20));
    expect(resolveCalls.at(-1)).toEqual({ source: 'Provider Two', voice: undefined });
    expect(loaded.at(-1)).toEqual({
      url: 'https://cdn.example/p2-1080.m3u8',
      startSec: 420,
      subtitleUrl: 'https://cdn.example/p2-en.vtt',
    });
    session.dispose();
  });

  it('reuses in-flight detail source lookup when Play is pressed before detail lookup finishes', async () => {
    const base = createMockMediaProvider({ liveMetadata: false });
    let resolveCount = 0;
    let releaseSources!: (list: readonly MovieSourceOption[]) => void;
    const deferred = new Promise<readonly MovieSourceOption[]>((resolve) => {
      releaseSources = resolve;
    });
    const film = makeItem('tt0944947', 'Game of Thrones', ['Drama'], 'Director', 9.2, 57);
    const provider: MovieProvider = {
      ...base,
      loadDetail: async () => ({ ...film, tmdbId: 1399 }),
      resolveSources: async () => {
        resolveCount += 1;
        return deferred;
      },
    };
    const session = createMoviesSession(provider);
    const detailPromise = session.openDetail(film);
    await new Promise((r) => setTimeout(r, 15));
    expect(session.get().detailLoadingSources).toBe(true);
    expect(resolveCount).toBe(1);

    const playPromise = session.startPlayback(film);
    expect(session.get().startingPlayback).toBe(true);
    await new Promise((r) => setTimeout(r, 15));
    expect(resolveCount).toBe(1);

    releaseSources([
      {
        id: 'lampa-0',
        label: 'Original',
        provider: 'lampa',
        server: 'Provider One',
        quality: '1080p',
        url: 'https://cdn.example/got-1080.m3u8',
        audioTracks: [{ id: 'a1', label: 'Original', language: 'en' }],
        subtitleTracks: [],
      },
    ]);
    await Promise.all([detailPromise, playPromise]);
    expect(resolveCount).toBe(1);
    expect(session.get().startingPlayback).toBe(false);
    expect(session.get().playback?.activeSourceId).toBe('lampa-0');
    session.dispose();
  });

  it('prefers resolved Jellyfin Direct over online sources, falls back when absent, and reports playback telemetry', async () => {
    const base = createMockMediaProvider({ liveMetadata: false });
    let heartbeats = 0;
    const reported: unknown[] = [];
    const mixed: readonly MovieSourceOption[] = [
      {
        id: 'online-4k',
        label: 'Online A',
        provider: 'lampa',
        server: 'Online A',
        quality: '2160p',
        url: 'https://cdn.example/a-4k.m3u8',
        audioTracks: [],
        subtitleTracks: [],
      },
      {
        id: 'jf-hls',
        label: 'Jellyfin HLS',
        provider: 'jellyfin',
        server: 'miku',
        quality: '4K',
        url: 'http://192.168.5.117:8096/master.m3u8',
        audioTracks: [],
        subtitleTracks: [],
      },
      {
        id: 'jf-direct',
        label: 'Jellyfin Direct',
        provider: 'jellyfin',
        server: 'miku',
        quality: '4K',
        url: 'http://192.168.5.117:8096/stream',
        audioTracks: [],
        subtitleTracks: [],
      },
    ];
    const provider: MovieProvider = {
      ...base,
      heartbeat: async () => {
        heartbeats += 1;
      },
      reportPlaybackMetrics: async (m) => {
        reported.push(m);
      },
      resolveSources: async (item) =>
        item.imdbId === 'tt-jf' ? mixed : [mixed[0]!],
    };

    const session = createMoviesSession(provider);
    expect(heartbeats).toBe(1);
    await session.startPlayback(makeItem('tt-jf', 'Matrix', ['Sci-Fi'], 'Wachowski', 8.7, 136));
    expect(session.get().playback?.activeSourceId).toBe('jf-direct');
    session.reportPlaybackMetrics({ ok: true, ttffMs: 950, fps: 24, stalled: false });
    expect(reported[0]).toEqual({
      ok: true,
      ttffMs: 950,
      fps: 24,
      stalled: false,
      provider: 'jellyfin',
      server: 'Jellyfin',
    });

    await session.startPlayback(makeItem('tt-online', 'Other', ['Action'], 'Dir', 7.5, 110));
    expect(session.get().playback?.activeSourceId).toBe('online-4k');
    session.dispose();
  });

  it('resumes series at synced season/episode and throttles playback-time UI notifications', async () => {
    const base = createMockMediaProvider({ liveMetadata: false });
    const resolvedArgs: { s?: number; e?: number }[] = [];
    const series: MovieItem = {
      ...makeItem('tt0903747', 'Breaking Bad', ['Crime', 'Drama'], 'Vince Gilligan', 9.5, 47),
      kind: 'series',
      seasons: [{ season: 1, episodes: [{ season: 1, episode: 1, title: 'Pilot' }] }],
      progress: {
        imdbId: 'tt0903747', season: 4, episode: 7,
        positionSec: 1654.8, durationSec: 2832.9, completionRatio: 0.584,
        lastSource: 'jellyfin', updatedAtMs: Date.now(),
      },
    };
    const provider: MovieProvider = {
      ...base,
      resolveSources: async (_item, s, e) => {
        resolvedArgs.push({ s, e });
        return [{
          id: 'jf-s4e7', label: 'Jellyfin Direct', provider: 'jellyfin', quality: '1080p',
          url: 'http://nas.local/s4e7', audioTracks: [], subtitleTracks: [],
        }];
      },
    };
    const session = createMoviesSession(provider);
    await session.startPlayback(series);
    expect(resolvedArgs.at(-1)).toEqual({ s: 4, e: 7 });
    expect(session.get().playback?.season).toBe(4);
    expect(session.get().playback?.episode).toBe(7);
    expect(session.get().playback?.time).toBeCloseTo(1654.8, 1);

    let emits = 0;
    const unsub = session.subscribe(() => { emits += 1; });
    for (let i = 1; i <= 10; i += 1) session.updatePlaybackTime(1654.8 + i * 0.04);
    expect(session.get().playback?.time).toBeCloseTo(1655.2, 2);
    expect(emits).toBeLessThanOrEqual(2);
    unsub();
    session.dispose();
  });

  it('applies artwork, audio, and subtitle language preferences and removes % match labels', async () => {
    const src: MovieSourceOption = {
      id: 's1',
      label: 'Default',
      provider: 'lampa',
      quality: '1080p',
      url: 'https://cdn.example/video.m3u8',
      audioTracks: [
        { id: 'a-ru', label: 'Russian Dub', language: 'ru' },
        { id: 'a-en', label: 'Original English', language: 'en' },
        { id: 'a-uk', label: 'Ukrainian Dub', language: 'uk' },
      ],
      subtitleTracks: [
        { id: 'sub-en', label: 'English', language: 'en' },
        { id: 'sub-uk', label: 'Ukrainian', language: 'uk' },
      ],
    };
    expect(matchingAudioId(src, undefined, ['uk', 'en'])).toBe('a-uk');
    expect(matchingAudioId(src, undefined, ['de', 'en'])).toBe('a-en');
    expect(matchingSubtitleId(src, [], 'off')).toBeNull();
    expect(matchingSubtitleId(src, ['fr', 'uk'], 'custom')).toBe('sub-uk');
    expect(matchingSubtitleId(src, [], 'auto')).toBe('sub-en');

    const localizedItem: MovieItem = {
      ...makeItem('tt-loc', 'Dune', ['Sci-Fi'], 'Denis Villeneuve', 8.5, 155),
      localizedTitle: 'Дюна',
    };
    expect(displayMovieTitle(localizedItem, ['en', 'ru'])).toBe('Dune');
    expect(displayMovieTitle(localizedItem, ['ru', 'en'])).toBe('Дюна');
    expect(displayMovieTitle(localizedItem, [])).toBe('Dune');
    const cyrBase: MovieItem = { ...localizedItem, title: 'Дюна', localizedTitle: 'Dune' };
    expect(displayMovieTitle(cyrBase, [])).toBe('Dune');
    expect(displayMovieTitle(cyrBase, ['en'])).toBe('Dune');

    const { ranked } = rankLocalRecommendations([localizedItem], []);
    expect(ranked[0]?.matchReason).toBeDefined();
    expect(ranked[0]?.matchReason).not.toContain('%');

    const session = createMoviesSession(createMockMediaProvider({ liveMetadata: false }));
    session.setSettingsOpen(true);
    expect(session.get().settingsOpen).toBe(true);
    session.setPreferences({ artworkLangs: ['ru', 'en'], audioLangs: ['uk', 'en'], subtitleMode: 'off', subtitleLangs: [] });
    expect(session.get().preferences).toMatchObject({
      artworkLangs: ['ru', 'en'],
      audioLangs: ['uk', 'en'],
      subtitleMode: 'off',
      subtitleLangs: [],
    });
    session.setSettingsOpen(false);
    session.dispose();
  });

  it('auto-falls back to the next source when playback yields zero frames', async () => {
    const base = createMockMediaProvider({ liveMetadata: false });
    const sources: readonly MovieSourceOption[] = [
      { id: 'bad-0', label: 'Bad Source', provider: 'lampa', server: 'Broken', quality: '2160p', url: 'https://bad.example/empty.mp4', audioTracks: [], subtitleTracks: [] },
      { id: 'good-1', label: 'Working', provider: 'lampa', server: 'Good', quality: '1080p', url: 'https://good.example/ok.m3u8', audioTracks: [], subtitleTracks: [] },
    ];
    const provider: MovieProvider = { ...base, resolveSources: async () => sources };
    const session = createMoviesSession(provider);
    await session.startPlayback(makeItem('tt0088763', 'Back to the Future', ['Sci-Fi'], 'Robert Zemeckis', 8.5, 116), { startSec: 120 });
    expect(session.get().playback?.activeSourceId).toBe('bad-0');

    session.reportPlaybackMetrics({ ok: false, stalled: true });
    expect(session.get().playback?.activeSourceId).toBe('good-1');
    expect(session.get().playback?.time).toBe(120);

    session.reportPlaybackMetrics({ ok: false, stalled: true });
    expect(session.get().playback).toBeNull();
    expect(session.get().error).toBeTruthy();
    session.dispose();
  });

  it('offloads Jellyfin artwork to external CDN by default and honors toggle off', () => {
    const jfItem: MovieItem = {
      ...makeItem('tt0088763', 'Back to the Future', ['Sci-Fi'], 'Robert Zemeckis', 8.5, 116),
      poster: 'http://nas.local:8096/Items/abc/Images/Primary?api_key=x',
      backdrop: 'http://nas.local:8096/Items/abc/Images/Backdrop?api_key=x',
    };
    expect(preferredArtworkUrl(jfItem, 'poster', true)).toBe(
      'https://live.metahub.space/poster/medium/tt0088763/img',
    );
    expect(preferredArtworkUrl(jfItem, 'backdrop', true)).toBe(
      'https://live.metahub.space/background/large/tt0088763/img',
    );
    expect(preferredArtworkUrl(jfItem, 'poster', false)).toBe(jfItem.poster);
    expect(preferredArtworkUrl(jfItem, 'backdrop', false)).toBe(jfItem.backdrop);

    // Offline cached local artwork (raw path or file://) is always preserved
    const offlineItem: MovieItem = {
      ...jfItem,
      poster: '/home/user/.local/share/yuzu-mediad/artwork/tt0088763-poster.jpg',
      backdrop: 'file:///home/user/.local/share/yuzu-mediad/artwork/tt0088763-backdrop.jpg',
    };
    expect(preferredArtworkUrl(offlineItem, 'poster', true)).toBe(offlineItem.poster);
    expect(preferredArtworkUrl(offlineItem, 'backdrop', true)).toBe(offlineItem.backdrop);

    // Synopses stay aligned with title language (never leak Cyrillic under English/Auto titles)
    const cyrSynItem: MovieItem = {
      ...offlineItem,
      title: 'Breaking Bad',
      synopsis: 'Школьный учитель химии Уолтер Уайт узнаёт, что болен.',
    };
    expect(displayMovieSynopsis(cyrSynItem, ['en'])).toBe('');
    expect(displayMovieSynopsis(cyrSynItem, [])).toBe('');
    expect(displayMovieSynopsis(cyrSynItem, ['ru'])).toBe(cyrSynItem.synopsis);
    const enSynItem: MovieItem = {
      ...cyrSynItem,
      synopsis: 'A chemistry teacher diagnosed with inoperable lung cancer turns to manufacturing.',
    };
    expect(displayMovieSynopsis(enSynItem, ['en'])).toBe(enSynItem.synopsis);
  });

  it('starts and removes offline downloads in session state', async () => {
    const base = createMockMediaProvider({ liveMetadata: false });
    const provider: MovieProvider = {
      ...base,
      startDownload: async (req) => ({
        id: `${req.imdbId}:s0e0`,
        imdbId: req.imdbId,
        season: 0,
        episode: 0,
        title: req.title,
        quality: req.quality,
        filePath: '/home/user/Videos/Cinema Downloads/tt0088763.mp4',
        status: 'downloading',
        bytesDownloaded: 0,
        totalBytes: 0,
        createdAtMs: 1,
        updatedAtMs: 1,
      }),
      removeDownload: async () => undefined,
    };
    const session = createMoviesSession(provider);
    const film = makeItem('tt0088763', 'Back to the Future', ['Sci-Fi'], 'Robert Zemeckis', 8.5, 116);
    await session.startDownload(film, {
      id: 'alloha-1080', label: 'Original', provider: 'lampa', quality: '1080p',
      url: 'https://cdn.example/bttf.m3u8', audioTracks: [], subtitleTracks: [],
    });
    expect(session.get().downloads).toHaveLength(1);
    expect(session.get().downloads[0]?.status).toBe('downloading');
    await session.removeDownload('tt0088763:s0e0');
    expect(session.get().downloads).toHaveLength(0);
    session.dispose();
  });

  it('prioritizes full dubbing by default across audio tracks and language matches', () => {
    const src: MovieSourceOption = {
      id: 's1',
      label: 'Original',
      provider: 'lampa',
      server: 'Alloha',
      quality: '1080p',
      url: 'https://example.test/stream.m3u8',
      audioTracks: [
        { id: 'orig', label: 'Original', language: 'en' },
        { id: 'mvo', label: 'Professional MVO', language: 'ru' },
        { id: 'dub', label: 'Дубляж', language: 'ru' },
      ],
      subtitleTracks: [],
    };
    expect(matchingAudioId(src, undefined, [])).toBe('dub');
    expect(matchingAudioId(src, undefined, ['ru'])).toBe('dub');
    expect(matchingAudioId(src, 'Original', [])).toBe('orig');
    expect(matchingAudioId(src, undefined, ['en'])).toBe('orig');
  });
});
