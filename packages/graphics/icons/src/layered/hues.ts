/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { ICON_TINT_COLORS } from '../appearance.js';
import { mixHex } from './mix.js';
import type { IconPaint } from './types.js';

const tint = (name: string): string =>
  ICON_TINT_COLORS.find(({ value }) => value === name)?.hex ?? '#8e8e93';

/** The one palette of icons: the colours that the system tints with, and what lies between them. */
export const ICON_HUES = Object.freeze({
  red: tint('red'),
  orange: tint('orange'),
  yellow: tint('yellow'),
  green: tint('green'),
  blue: tint('blue'),
  purple: tint('purple'),
  pink: tint('pink'),
  graphite: tint('graphite'),
  coral: '#ff6b4a',
  magenta: '#e64fd2',
  violet: '#6c5cff',
  indigo: '#3b2ba8',
  cyan: '#2cc4ff',
  mint: '#12cfa6',
  citrus: '#a3dc22',
  slate: '#6d7a92',
  paper: '#ffffff',
  ink: '#000000',
});
export type IconHue = keyof typeof ICON_HUES;

/** A colour of the palette, lighter above 0 and darker below it, to white at 1 and black at -1. */
export const hue = (name: IconHue, lift = 0): string =>
  mixHex(ICON_HUES[name], lift < 0 ? ICON_HUES.ink : ICON_HUES.paper, Math.abs(lift));

/** From one lift at the top to another at the bottom. */
export const ramp = (name: IconHue, top: number, bottom: number): IconPaint => [
  hue(name, top),
  hue(name, bottom),
];
