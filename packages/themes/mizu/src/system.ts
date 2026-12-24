/* SPDX-License-Identifier: Apache-2.0. */
import { rgba, type ColorValue } from '@kgx/ir';
import {
  resolveTheme,
  resolvePreset,
  type KgxTheme,
  type ThemePreset,
  type ThemeSelection,
} from '@kgx/theme';
// The named hues of the system in sRGB, for light and for dark.
export const systemSwatches = {
  Neutral: [
    [142, 142, 147],
    [152, 152, 157],
  ],
  Red: [
    [255, 56, 60],
    [255, 66, 69],
  ],
  Orange: [
    [255, 141, 40],
    [255, 146, 48],
  ],
  Yellow: [
    [255, 204, 0],
    [255, 214, 0],
  ],
  Green: [
    [52, 199, 89],
    [48, 209, 88],
  ],
  Teal: [
    [0, 195, 208],
    [0, 210, 224],
  ],
  Cyan: [
    [0, 192, 232],
    [60, 211, 254],
  ],
  Blue: [
    [0, 136, 255],
    [0, 145, 255],
  ],
  Indigo: [
    [97, 85, 245],
    [109, 124, 255],
  ],
  Purple: [
    [203, 48, 224],
    [219, 52, 242],
  ],
  Pink: [
    [255, 45, 85],
    [255, 55, 95],
  ],
} as const;
export type SystemAccent = keyof typeof systemSwatches;
type Mode = 'light' | 'dark';
export function systemColor(value: SystemAccent, mode: Mode) {
  const [r, g, b] = systemSwatches[value][mode === 'dark' ? 1 : 0];
  return rgba(r, g, b);
}
/** The same named hues drive tags, badges, charts and the Studio colour chooser. */
export function systemSpectrum(mode: Mode) {
  return {
    hueRed: systemColor('Red', mode),
    hueOrange: systemColor('Orange', mode),
    hueYellow: systemColor('Yellow', mode),
    hueGreen: systemColor('Green', mode),
    hueAmber: mode === 'dark' ? rgba(255, 184, 28) : rgba(255, 172, 0),
    hueTeal: systemColor('Teal', mode),
    hueCyan: systemColor('Cyan', mode),
    hueBlue: systemColor('Blue', mode),
    hueViolet: systemColor('Purple', mode),
    hueRose: systemColor('Pink', mode),
  };
}

/** What is written and drawn on an accent: white, and dark only on yellow, where white is lost. */
export const accentInk = (value: SystemAccent): ColorValue =>
  value === 'Yellow' ? rgba(0, 0, 0) : rgba(255, 255, 255);

/** A palette with another accent. `onAccent` is the colour of text, icons and thumbs on it. */
export function mizuAccentSelection(
  source: KgxTheme | ThemePreset,
  value: SystemAccent,
  systemColors = false,
  onAccent: ColorValue = accentInk(value),
): ThemeSelection {
  if (value === 'Neutral' && !systemColors) return {};
  const base = source.kind === 'kgx.theme-preset' ? resolvePreset(source) : resolveTheme(source);
  const {
    radii: _r,
    blur: _b,
    fontFamilies: _f,
    breakpoints: _bp,
    ...spec
  } = base.definition.definition;
  function colors(mode: Mode) {
    const hues = { ...(systemColors ? systemSpectrum(mode) : {}), ...spec.overrides?.[mode] };
    if (value === 'Neutral') return hues;
    const accent = systemColor(value, mode);
    const [r, g, b] = systemSwatches[value][mode === 'dark' ? 1 : 0];
    const hover = (c: number) => Math.round(mode === 'dark' ? c + (255 - c) * 0.1 : c * 0.92);
    return {
      ...hues,
      accent,
      controlAccent: accent,
      switchOn: accent,
      accentForeground: onAccent,
      accentHover: rgba(hover(r), hover(g), hover(b)),
    };
  }
  const overrides = { dark: colors('dark'), light: colors('light') };
  // Scope the new palette to this preview. A change of accent must preserve the family's metrics.
  return {
    overrides: {
      palettes: {
        [base.paletteId]: { ...spec, overrides },
      },
    },
  };
}
