/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { resolveColorToRgbaTuple } from '@kgx/host';
import { colorToken, type SemanticColorToken } from '@kgx/ir';
export const SWATCHES = [
  'accent',
  'hueBlue',
  'hueViolet',
  'hueRose',
  'hueOrange',
  'hueYellow',
  'hueGreen',
  'hueTeal',
  'textSecondary',
  'infoForeground',
] as const satisfies readonly SemanticColorToken[];
/** The plain ground of a person who chose no colour, and then the colours. */
export const GROUNDS = ['controlFill', ...SWATCHES] as const;
export type Ground = (typeof GROUNDS)[number];
export const ground = (value: unknown): Ground =>
  GROUNDS.find((token) => token === value) ?? 'controlFill';
/** Whether a ground has a colour of its own. What lies on it is then of clear glass. */
export const isColourful = (token: Ground): boolean =>
  token !== 'controlFill' && token !== 'textSecondary' && token !== 'infoForeground';
export type Swatch = (typeof SWATCHES)[number];
export const swatch = (value: unknown, fallback: Swatch = 'accent') =>
  SWATCHES.find((token) => token === value) ?? fallback;
export const shine = colorToken('infoForeground');
export const shade = colorToken('shadow', 1);

/** On a brighter ground than this, dark ink reads better than light. */
const BRIGHT = 0.5;
/** Whether a colour is bright, as yellow is in every theme and the accent may be. */
export function isBright([r, g, b]: ReturnType<typeof resolveColorToRgbaTuple>): boolean {
  const linear = [r, g, b].map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0) > BRIGHT;
}
