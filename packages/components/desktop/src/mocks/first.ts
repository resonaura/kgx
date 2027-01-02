/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Wishes } from '../core/wishes.js';
import { detectUserInputSources, MENU } from '../settings/preferences.js';
import { PAGE_KEYS } from './keyboard.js';

/** What the person has before they change anything. */
export const FIRST: Partial<Wishes> = {
  keys: PAGE_KEYS,
  dock: {
    side: 'bottom',
    apps: [
      'files',
      'app-store',
      'messages',
      'phone-mirror',
      'notes',
      'calendar',
      'weather',
      'maps',
      'locator',
      'photos',
      'music',
      'cinema',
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

/** Demo defaults incorporating user browser languages for keyboard input sources. */
export function initialDemoWishes(
  wishes?: Partial<Wishes>,
  browserLanguages?: readonly string[],
): Partial<Wishes> {
  const sources = detectUserInputSources(browserLanguages);
  return {
    ...FIRST,
    ...wishes,
    menu: { ...MENU, ...FIRST.menu, sources, ...wishes?.menu },
  };
}
