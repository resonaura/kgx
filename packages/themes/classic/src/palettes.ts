/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Classic palettes. Every Classic colour is a semantic token, so a scheme is only a palette:
 * face → surface/card/controlFill, bevel highlight/light/shadow/dark shadow → materialRim/
 * borderSubtle/border/materialEdge, wells → surfaceSecondary, title bar → accent (gradient end
 * accentHover) with accentForeground text, desktop → canvas.
 */

import { rgba, type ColorValue, type SemanticColorToken } from '@kazumigx/ir';
import type { PaletteSpec } from '@kazumigx/theme';
import { CLASSIC_SCHEMES, type ClassicScheme } from './schemes.js';

function fromHex(hex: string): ColorValue {
  const n = Number.parseInt(hex.slice(1), 16);
  return rgba((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

/** OKLCH hue and chroma of an sRGB hex colour, for the tokens a scheme leaves to derivation. */
export function oklchOf(hex: string): { hue: number; chroma: number } {
  const n = Number.parseInt(hex.slice(1), 16);
  const lin = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const [r = 0, g = 0, b = 0] = lin;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const hue = ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
  return { hue: Number(hue.toFixed(1)), chroma: Number(Math.hypot(a, bb).toFixed(3)) };
}

export type ClassicColors = Omit<ClassicScheme, 'id' | 'name'>;

export function classicTokens(c: ClassicColors): Partial<Record<SemanticColorToken, ColorValue>> {
  const face = fromHex(c.face);
  const text = fromHex(c.text);
  return {
    surface: face,
    card: face,
    controlFill: face,
    materialRim: fromHex(c.highlight),
    borderSubtle: fromHex(c.light),
    border: fromHex(c.shadow),
    materialEdge: fromHex(c.darkShadow),
    surfaceSecondary: fromHex(c.well),
    canvas: fromHex(c.desktop),
    accent: fromHex(c.title),
    accentHover: fromHex(c.titleEnd),
    accentForeground: fromHex(c.titleText),
    textPrimary: text,
    ink: text,
    // Windows has no secondary text; the disabled grey is unreadable on the face, so secondary
    // and muted text keep the full text colour.
    textSecondary: text,
    textMuted: text,
  };
}

export function classicPalette(
  id: string,
  name: string,
  c: ClassicColors,
  hues?: Pick<PaletteSpec, 'neutral' | 'accent'>,
): PaletteSpec {
  const neutral = oklchOf(c.face);
  const accent = oklchOf(c.title);
  return {
    id,
    name,
    neutral: hues?.neutral ?? (neutral.chroma < 0.01 ? { hue: 0, chroma: 0 } : neutral),
    accent:
      hues?.accent ??
      (accent.chroma < 0.02 ? { mode: 'monochrome' } : { mode: 'chromatic', ...accent }),
    overrides: { light: classicTokens(c) },
  };
}

/** Windows 95/98 Standard; Windows 98 draws its title gradient to `titleEnd`. */
export const STANDARD: ClassicColors = {
  face: '#c0c0c0',
  highlight: '#ffffff',
  light: '#dfdfdf',
  shadow: '#808080',
  darkShadow: '#000000',
  well: '#ffffff',
  desktop: '#008080',
  title: '#000080',
  titleEnd: '#1084d0',
  titleText: '#ffffff',
  text: '#000000',
  disabledText: '#808080',
};

/** Windows 2000 Standard as the `2000` variant draws it (title #0a246a → #a6caf0). */
export const STANDARD_2000: ClassicColors = {
  ...STANDARD,
  face: '#d4d0c8',
  desktop: '#3a6ea5',
  title: '#0a246a',
  titleEnd: '#a6caf0',
};

/** The `2000` variant's Standard palette. */
export const STANDARD_2000_PALETTE: PaletteSpec = classicPalette(
  'standard',
  'Standard',
  STANDARD_2000,
  {
    neutral: { hue: 70, chroma: 0.008 },
    accent: { mode: 'chromatic', hue: 258, chroma: 0.16 },
  },
);

export const CLASSIC_PALETTES: Readonly<Record<string, PaletteSpec>> = Object.fromEntries([
  [
    'standard',
    classicPalette('standard', 'Standard', STANDARD, {
      neutral: { hue: 0, chroma: 0 },
      accent: { mode: 'chromatic', hue: 264, chroma: 0.19 },
    }),
  ],
  ...CLASSIC_SCHEMES.map((s): [string, PaletteSpec] => [s.id, classicPalette(s.id, s.name, s)]),
]);
