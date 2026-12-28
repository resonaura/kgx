/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Wishes } from '../core/wishes.js';
import { PAGE_KEYS } from './keyboard.js';

/** What the person has before they change anything. */
export const FIRST: Partial<Wishes> = {
  keys: PAGE_KEYS,
  dock: {
    side: 'bottom',
    apps: [
      'files',
      'notes',
      'calendar',
      'weather',
      'photos',
      'viewer',
      'editor',
      'clock',
      'calculator',
      'fonts',
      'terminal',
      'monitor',
      'settings',
    ],
    tile: 48,
    magnification: 1.5,
    autoHide: false,
  },
};
