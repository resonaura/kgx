/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Program } from '../catalogue.js';

export const MAPS: Program = {
  id: 'maps',
  categories: ['Utility', 'Network'],
  name: 'Maps',
  title: 'Maps',
  keywords: [
    'map',
    'route',
    'directions',
    'navigation',
    'globe',
    'satellite',
    'address',
    'places',
    'карта',
    'карты',
    'маршрут',
    'навигация',
    'адрес',
    'карти',
    'навігація',
  ],
  width: 1120,
  height: 720,
  ownTitle: 52,
  opens: ['x-scheme-handler/geo'],
  limits: { minWidth: 680, minHeight: 460 },
};
