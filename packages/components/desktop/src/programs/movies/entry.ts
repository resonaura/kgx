/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Program } from '../catalogue.js';

export const CINEMA: Program = {
  id: 'cinema',
  categories: ['Audio', 'Graphics', 'Network'],
  name: 'Cinema',
  title: 'Cinema',
  opens: ['video/mp4', 'video/x-matroska', 'video/webm'],
  width: 1180,
  height: 760,
  ownTitle: 52,
  limits: { minWidth: 740, minHeight: 480 },
  keywords: [
    'cinema',
    'movies',
    'tv',
    'series',
    'films',
    'jellyfin',
    'lampa',
    'cub',
    'player',
    'watch',
    'кино',
    'фильмы',
    'сериалы',
    'кіно',
    'фільми',
  ],
};
