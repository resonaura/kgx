/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { metahubBackdrop, metahubLogo, metahubPoster, youtubeTrailerOf } from './cinemeta.js';
import type { MovieItem } from './types.js';

function withArt(item: MovieItem, ytId?: string): MovieItem {
  const trailers = ytId ? [youtubeTrailerOf(ytId, `${item.title} — Official Trailer`)] : undefined;
  return {
    ...item,
    poster: item.poster ?? metahubPoster(item.imdbId),
    backdrop: item.backdrop ?? metahubBackdrop(item.imdbId),
    logo: item.logo ?? metahubLogo(item.imdbId),
    ...(trailers ? { trailerUrl: trailers[0]!.url, trailers } : {}),
  };
}

/**
 * Offline fallback catalog (used ONLY if live Cinemeta/IMDb fetch is unreachable or in unit tests).
 * Carries zero fabricated connectors — real IMDb IDs, official artwork URLs, and official trailers.
 */
export const SEED_CATALOG: readonly MovieItem[] = [
  withArt(
    {
      imdbId: 'tt15239678',
      kind: 'movie',
      title: 'Dune: Part Two',
      year: 2024,
      runtimeMin: 166,
      rating: 8.6,
      genres: ['Sci-Fi', 'Adventure', 'Drama'],
      keywords: ['desert', 'prophecy', 'empire', 'arrakis', 'epic'],
      directors: ['Denis Villeneuve'],
      cast: ['Timothée Chalamet', 'Zendaya', 'Rebecca Ferguson', 'Javier Bardem'],
      language: 'en',
      synopsis:
        'Paul Atreides unites with the Fremen on Arrakis while confronting a vision of the future only he can foresee.',
      availableProviders: [],
    },
    'Way9Dexny3w',
  ),
  withArt(
    {
      imdbId: 'tt11280740',
      kind: 'series',
      title: 'Severance',
      year: 2022,
      runtimeMin: 48,
      rating: 8.7,
      genres: ['Thriller', 'Sci-Fi', 'Mystery'],
      keywords: ['office', 'memory', 'corporate', 'conspiracy', 'psychological'],
      directors: ['Ben Stiller'],
      cast: ['Adam Scott', 'Britt Lower', 'Zach Cherry', 'John Turturro'],
      language: 'en',
      synopsis:
        'Employees at Lumon Industries undergo a surgical procedure dividing their work memories from their personal lives.',
      availableProviders: [],
      seasons: [
        {
          season: 1,
          title: 'Season 1',
          episodes: [
            {
              id: 'sev-1-1',
              season: 1,
              episode: 1,
              title: 'Good News About Hell',
              overview: 'Mark is promoted to lead a team whose memories are surgically separated.',
              runtimeMin: 57,
            },
            {
              id: 'sev-1-2',
              season: 1,
              episode: 2,
              title: 'Half Loop',
              overview: 'The team trains new hire Helly on macrodata refinement.',
              runtimeMin: 55,
            },
          ],
        },
      ],
    },
    'xEQP4VVuyrY',
  ),
  withArt(
    {
      imdbId: 'tt1856101',
      kind: 'movie',
      title: 'Blade Runner 2049',
      year: 2017,
      runtimeMin: 164,
      rating: 8.0,
      genres: ['Sci-Fi', 'Thriller', 'Drama'],
      keywords: ['cyberpunk', 'noir', 'memory', 'future', 'rain'],
      directors: ['Denis Villeneuve'],
      cast: ['Ryan Gosling', 'Harrison Ford', 'Ana de Armas', 'Sylvia Hoeks'],
      language: 'en',
      synopsis:
        'A young blade runner uncovers a long-buried secret that leads him to seek out former LAPD officer Rick Deckard.',
      availableProviders: [],
    },
    'gCcx85zbxz4',
  ),
  withArt(
    {
      imdbId: 'tt2543164',
      kind: 'movie',
      title: 'Arrival',
      year: 2016,
      runtimeMin: 116,
      rating: 7.9,
      genres: ['Sci-Fi', 'Drama', 'Mystery'],
      keywords: ['linguistics', 'time', 'first-contact', 'atmospheric'],
      directors: ['Denis Villeneuve'],
      cast: ['Amy Adams', 'Jeremy Renner', 'Forest Whitaker'],
      language: 'en',
      synopsis:
        'A linguist works with the military to communicate with alien visitors after twelve mysterious spacecraft touch down.',
      availableProviders: [],
    },
    'tFMo3UJ4B4g',
  ),
  withArt(
    {
      imdbId: 'tt0470752',
      kind: 'movie',
      title: 'Ex Machina',
      year: 2014,
      runtimeMin: 108,
      rating: 7.7,
      genres: ['Sci-Fi', 'Thriller', 'Drama'],
      keywords: ['ai', 'minimalist', 'isolation', 'turing', 'psychological'],
      directors: ['Alex Garland'],
      cast: ['Domhnall Gleeson', 'Alicia Vikander', 'Oscar Isaac'],
      language: 'en',
      synopsis:
        'A programmer is selected to administer the Turing test to an intelligent humanoid robot inside a remote alpine retreat.',
      availableProviders: [],
    },
    'EoQuVnKhxaM',
  ),
  withArt(
    {
      imdbId: 'tt6751668',
      kind: 'movie',
      title: 'Parasite',
      year: 2019,
      runtimeMin: 132,
      rating: 8.5,
      genres: ['Thriller', 'Drama', 'Comedy'],
      keywords: ['class', 'architecture', 'satire', 'seoul', 'twist'],
      directors: ['Bong Joon-ho'],
      cast: ['Song Kang-ho', 'Lee Sun-kyun', 'Cho Yeo-jeong', 'Choi Woo-shik'],
      language: 'ko',
      synopsis:
        'Greed and class discrimination threaten a newly formed symbiotic relationship between the wealthy Park family and the Kim clan.',
      availableProviders: [],
    },
    '5xH0HfJHsaY',
  ),
  withArt(
    {
      imdbId: 'tt14688458',
      kind: 'series',
      title: 'Silo',
      year: 2023,
      runtimeMin: 50,
      rating: 8.1,
      genres: ['Sci-Fi', 'Drama', 'Mystery'],
      keywords: ['bunker', 'dystopia', 'engineering', 'secrets'],
      directors: ['Morten Tyldum'],
      cast: ['Rebecca Ferguson', 'Tim Robbins', 'Common', 'Steve Zahn'],
      language: 'en',
      synopsis:
        'In a ruined and toxic future, thousands live in a giant underground silo governed by regulations they believe protect them.',
      availableProviders: [],
    },
    '8ZYhuvIv1pA',
  ),
  withArt(
    {
      imdbId: 'tt14452776',
      kind: 'series',
      title: 'The Bear',
      year: 2022,
      runtimeMin: 34,
      rating: 8.6,
      genres: ['Drama', 'Comedy'],
      keywords: ['kitchen', 'chicago', 'chef', 'fast-paced', 'family'],
      directors: ['Christopher Storer'],
      cast: ['Jeremy Allen White', 'Ayo Edebiri', 'Ebon Moss-Bachrach'],
      language: 'en',
      synopsis:
        'A young fine-dining chef returns to Chicago to run his family’s chaotic sandwich shop and transform it.',
      availableProviders: [],
    },
    'y-cqqAJIXhs',
  ),
  withArt(
    {
      imdbId: 'tt0816692',
      kind: 'movie',
      title: 'Interstellar',
      year: 2014,
      runtimeMin: 169,
      rating: 8.7,
      genres: ['Sci-Fi', 'Adventure', 'Drama'],
      keywords: ['wormhole', 'relativity', 'space', 'gravity', 'epic'],
      directors: ['Christopher Nolan'],
      cast: ['Matthew McConaughey', 'Anne Hathaway', 'Jessica Chastain'],
      language: 'en',
      synopsis:
        'A team of explorers travel through a wormhole in space in an attempt to ensure humanity’s survival.',
      availableProviders: [],
    },
    'zSWdZVtXT7E',
  ),
  withArt(
    {
      imdbId: 'tt9362722',
      kind: 'movie',
      title: 'Spider-Man: Across the Spider-Verse',
      year: 2023,
      runtimeMin: 140,
      rating: 8.6,
      genres: ['Animation', 'Action', 'Sci-Fi'],
      keywords: ['multiverse', 'stylized', 'brooklyn', 'visuals'],
      directors: ['Joaquim Dos Santos'],
      cast: ['Shameik Moore', 'Hailee Steinfeld', 'Oscar Isaac'],
      language: 'en',
      synopsis:
        'Miles Morales catapults across the Multiverse and encounters a team of Spider-People charged with protecting its existence.',
      availableProviders: [],
    },
    'cqGjhVJWtEg',
  ),
];
