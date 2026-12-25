/* SPDX-License-Identifier: Apache-2.0. */
import { leanTo, type SwatchTint } from './tint.js';
import { rgba, type ColorValue, type Srgb } from '@kgx/ir';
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
/** A named hue as three numbers; with a `tint` it leans to that. */
export function systemSwatch(value: SystemAccent, mode: Mode, tint?: SwatchTint): Srgb {
  const swatch = systemSwatches[value][mode === 'dark' ? 1 : 0];
  return tint ? leanTo(swatch, tint[mode]) : swatch;
}
export function systemColor(value: SystemAccent, mode: Mode, tint?: SwatchTint) {
  const [r, g, b] = systemSwatch(value, mode, tint);
  return rgba(r, g, b);
}
const AMBER = { light: [255, 172, 0], dark: [255, 184, 28] } as const;
/** The same named hues drive tags, badges, charts and the Studio colour chooser. */
export function systemSpectrum(mode: Mode, tint?: SwatchTint) {
  const color = (value: SystemAccent) => systemColor(value, mode, tint);
  const [r, g, b] = tint ? leanTo(AMBER[mode], tint[mode]) : AMBER[mode];
  return {
    hueRed: color('Red'),
    hueOrange: color('Orange'),
    hueYellow: color('Yellow'),
    hueGreen: color('Green'),
    hueAmber: rgba(r, g, b),
    hueTeal: color('Teal'),
    hueCyan: color('Cyan'),
    hueBlue: color('Blue'),
    hueViolet: color('Purple'),
    hueRose: color('Pink'),
  };
}

/** Charts tell their series apart by these, in this order. */
const SERIES = [
  'hueBlue',
  'hueGreen',
  'hueOrange',
  'hueViolet',
  'hueCyan',
  'hueRose',
  'hueYellow',
  'hueTeal',
] as const;

export function chartColors(hues: ReturnType<typeof systemSpectrum>) {
  const [chart1, chart2, chart3, chart4, chart5, chart6, chart7, chart8] = SERIES.map(
    (name) => hues[name],
  );
  return { chart1, chart2, chart3, chart4, chart5, chart6, chart7, chart8 };
}

/** What is written and drawn on an accent: white, and dark only on yellow, where white is lost. */
export const accentInk = (value: SystemAccent): ColorValue =>
  value === 'Yellow' ? rgba(0, 0, 0) : rgba(255, 255, 255);

/**
 * A palette with another accent. `onAccent` is the colour of text, icons and thumbs on it. With a
 * `tint` the accent leans to that, and so do the named hues where they are those of the system.
 */
export function mizuAccentSelection(
  source: KgxTheme | ThemePreset,
  value: SystemAccent,
  systemColors = false,
  onAccent: ColorValue = accentInk(value),
  tint?: SwatchTint,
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
    const own = spec.overrides?.[mode];
    const spectrum = systemSpectrum(mode, tint);
    const system = systemColors ? { ...spectrum, ...(tint ? chartColors(spectrum) : {}) } : {};
    // The colours of a palette go before those of the system, and a tint before both.
    const hues = tint ? { ...own, ...system } : { ...system, ...own };
    if (value === 'Neutral') return hues;
    const [r, g, b] = systemSwatch(value, mode, tint);
    const accent = rgba(r, g, b);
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
