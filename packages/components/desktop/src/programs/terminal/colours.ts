/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { resolveTerminalPalette, type TerminalPalette } from '@kgx/console';

const palette = (
  mode: 'dark' | 'light',
  background: string,
  foreground: string,
  ansi: string,
): TerminalPalette => ({
  ...resolveTerminalPalette(mode),
  background,
  foreground,
  cursor: foreground,
  cursorAccent: background,
  ansi16: ansi.split(' '),
});

/** Colours of our own beside those of the desktop. */
const OWN = {
  grove: palette(
    'dark',
    '#10201b',
    '#dfe9d8',
    '#20342d #f2766b #8fce7e #f3cf5b #7db7e8 #d39be0 #76d0c0 #cfdccb #5b7268 #ff978c #abe39a #ffe07f #a0cdf5 #e6b6f0 #98e3d5 #f6fbf2',
  ),
  dusk: palette(
    'dark',
    '#1c1a2b',
    '#e4e0f2',
    '#2f2c45 #f27a93 #95d49b #f0c987 #8fa8f7 #c99bf2 #82cfe6 #d2cee4 #6c678b #ff9bb0 #b2e8b6 #ffdda6 #afc1ff #deb9ff #a5e2f5 #faf8ff',
  ),
  paper: palette(
    'light',
    '#f8f3e6',
    '#3b362c',
    '#3b362c #b8383d #4d7a1f #946200 #2b66a8 #8a3f91 #1b7a79 #6e675a #8b8374 #cf4f52 #61912c #ad7710 #3f7dc2 #a256a9 #2d9190 #26221a',
  ),
} as const;

export const COLOURS = [
  { value: 'desktop', label: 'As the desktop' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'grove', label: 'Grove' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'paper', label: 'Paper' },
] as const;

export type Colours = (typeof COLOURS)[number]['value'];

const BASE = {
  dark: resolveTerminalPalette('dark'),
  // Deep enough to be read on what shines through a light window.
  light: palette(
    'light',
    '#ffffff',
    '#161616',
    '#161616 #c4262e #1f7f3a #8a6200 #1f5fd0 #9a36b8 #0d7489 #6b6b70 #4a4a50 #d03439 #238042 #946900 #2a68dc #a442c4 #0f7d93 #2a2a2d',
  ),
};

/** The same object for the same wish, so that nothing is drawn anew without a reason. */
export function paletteOf(colours: Colours, dark: boolean): TerminalPalette {
  if (colours === 'grove' || colours === 'dusk' || colours === 'paper') return OWN[colours];
  return colours === 'dark' || (colours === 'desktop' && dark) ? BASE.dark : BASE.light;
}

export const isDark = (colours: Colours, dark: boolean): boolean =>
  colours === 'desktop' ? dark : colours !== 'light' && colours !== 'paper';
