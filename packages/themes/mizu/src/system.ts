/* SPDX-License-Identifier: Apache-2.0. */
import { rgba } from '@kgx/ir';
import {
  resolveTheme,
  resolvePreset,
  type KgxTheme,
  type ThemePreset,
  type ThemeSelection,
} from '@kgx/theme';
// AppKit system colors resolved into sRGB for Aqua and Dark Aqua.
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
// The same named hues drive tags, badges and the Studio color chooser.
function systemSpectrum(mode: Mode) {
  return {
    hueRed: systemColor('Red', mode),
    hueOrange: systemColor('Orange', mode),
    hueYellow: systemColor('Yellow', mode),
    hueGreen: systemColor('Green', mode),
    hueTeal: systemColor('Teal', mode),
    hueBlue: systemColor('Blue', mode),
    hueViolet: systemColor('Purple', mode),
    hueRose: systemColor('Pink', mode),
  };
}

export function mizuAccentSelection(
  source: KgxTheme | ThemePreset,
  value: SystemAccent,
  systemColors = false,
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
    const channel = (c: number) => (c < 11 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4);
    const lightness = 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    const accentForeground = lightness > 0.179 ? rgba(0, 0, 0) : rgba(255, 255, 255);
    const hover = (c: number) => Math.round(mode === 'dark' ? c + (255 - c) * 0.1 : c * 0.92);
    return {
      ...hues,
      accent,
      controlAccent: accent,
      switchOn: accent,
      accentForeground,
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
