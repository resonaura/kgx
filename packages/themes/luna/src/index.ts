/*
 * Luna: a 2001-era desktop family with Blue, Olive, and Silver color schemes — rounded window
 * caps, glossy vertical gradients, and soft-cornered buttons — expressed purely as gradients,
 * borders, and corner radii. No Microsoft bitmaps, glyphs, or fonts are bundled.
 */

import { buttonContract, cardContract, inputContract, windowContract } from '@kazumigx/contracts';
import {
  GradientMaterial,
  SolidMaterial,
  corners,
  insets,
  px,
  rgba,
  type ColorValue,
  type GradientStop,
} from '@kazumigx/ir';
import { defineRecipe } from '@kazumigx/styles';
import {
  defineComponentRecipe,
  defineThemePreset,
  extendTheme,
  slot,
  type PaletteSpec,
  type ThemeLayer,
} from '@kazumigx/theme';
import { base } from '@kazumigx/theme-base';

const vertical = (...stops: readonly ColorValue[]): GradientMaterial =>
  new GradientMaterial(
    stops.map((color, i): GradientStop => ({ offset: i / (stops.length - 1), color })),
    180,
  );

const white = rgba(255, 255, 255);

export const lunaButtonRecipe = defineRecipe({
  base: {
    layout: {
      height: px(23),
      padding: insets(0, 12),
      alignItems: 'center',
      justifyContent: 'center',
    },
    material: vertical(white, rgba(236, 235, 230), rgba(214, 208, 197)),
    border: { width: 1, style: 'solid', color: rgba(0, 60, 116) },
    corners: corners(3, 'round'),
    typography: { fontFamily: 'sans', size: 11 },
    cursor: 'default',
    selectNone: true,
    transitionMs: 80,
    states: {
      hover: {
        shadows: [
          {
            offsetX: 0,
            offsetY: 0,
            blurRadius: 0,
            spreadRadius: 2,
            color: rgba(248, 179, 48),
            inset: true,
          },
        ],
      },
      pressed: { material: vertical(rgba(205, 202, 195), rgba(227, 226, 218)) },
      focus: {
        shadows: [
          {
            offsetX: 0,
            offsetY: 0,
            blurRadius: 0,
            spreadRadius: 2,
            color: rgba(140, 170, 230),
            inset: true,
          },
        ],
      },
      disabled: {
        textColor: rgba(161, 161, 146),
        border: { width: 1, color: rgba(201, 199, 186) },
      },
    },
  },
});

interface Scheme {
  readonly id: string;
  readonly name: string;
  readonly hue: number;
  readonly chroma: number;
  readonly caption: readonly ColorValue[];
  readonly face: ColorValue;
}

const SCHEMES: readonly Scheme[] = [
  {
    id: 'blue',
    name: 'Blue',
    hue: 262,
    chroma: 0.17,
    caption: [rgba(0, 88, 238), rgba(53, 147, 255), rgba(0, 83, 225), rgba(0, 61, 215)],
    face: rgba(236, 233, 216),
  },
  {
    id: 'olive',
    name: 'Olive Green',
    hue: 125,
    chroma: 0.09,
    caption: [rgba(139, 161, 105), rgba(192, 206, 150), rgba(146, 163, 106), rgba(117, 137, 81)],
    face: rgba(236, 233, 216),
  },
  {
    id: 'silver',
    name: 'Silver',
    hue: 250,
    chroma: 0.02,
    caption: [rgba(192, 192, 207), rgba(248, 248, 250), rgba(200, 200, 212), rgba(166, 166, 184)],
    face: rgba(224, 223, 227),
  },
];

const paletteOf = (s: Scheme): PaletteSpec => ({
  id: s.id,
  name: s.name,
  neutral: { hue: 85, chroma: 0.012 },
  accent: { mode: 'chromatic', hue: s.hue, chroma: s.chroma },
  overrides: { light: { surface: s.face, card: s.face, controlFill: s.face } },
});

/** A scheme variant only re-skins the caption and picks its palette by default. */
const schemeLayer = (s: Scheme): ThemeLayer => ({
  defaults: { palette: s.id },
  components: defineComponentRecipe(windowContract, {
    slots: {
      titlebar: slot.style({
        material: vertical(...s.caption),
        corners: { topLeft: 8, topRight: 8, bottomLeft: 0, bottomRight: 0, shape: 'round' },
        layout: { height: px(30), padding: insets(0, 6) },
        typography: { weight: 700, size: 13, color: white },
      }),
    },
  }),
});

const variants = Object.fromEntries(SCHEMES.map((s) => [s.id, schemeLayer(s)]));

export const luna = extendTheme(base, {
  id: 'luna',
  name: 'Luna',
  geometry: {
    radii: { control: 3, field: 0, inset: 0, card: 4, panel: 8, pill: 999 },
    blur: { sm: 0, md: 0, lg: 0, glass: 0 },
    fontFamilies: {
      sans: 'Tahoma, "Segoe UI", Verdana, sans-serif',
      mono: '"Lucida Console", "Courier New", monospace',
      display: '"Trebuchet MS", Tahoma, sans-serif',
    },
  },
  palettes: Object.fromEntries(SCHEMES.map((s) => [s.id, paletteOf(s)])),
  variants,
  materials: {
    solid: {
      control: vertical(white, rgba(236, 235, 230), rgba(214, 208, 197)),
      surface: new SolidMaterial(rgba(236, 233, 216)),
      card: new SolidMaterial(white),
      overlay: new SolidMaterial(rgba(236, 233, 216)),
    },
  },
  overlays: { plain: { scrim: null } },
  defaults: {
    variant: 'blue',
    palette: 'blue',
    appearance: 'light',
    material: 'solid',
    overlay: 'plain',
  },
  components: {
    ...defineComponentRecipe(buttonContract, {
      recipe: lunaButtonRecipe,
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({
          border: { width: 1, color: rgba(172, 168, 153) },
          corners: corners(4, 'round'),
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(inputContract, {
      slots: {
        field: slot.style({
          border: { width: 1, color: rgba(127, 157, 185) },
          corners: corners(0, 'round'),
        }),
        decoration: slot.disabled,
      },
    }),
  },
});

export const lunaBlue = defineThemePreset({
  id: 'luna-blue',
  name: 'Luna Blue',
  theme: luna,
  selection: { variant: 'blue', palette: 'blue' },
});
export const lunaOlive = defineThemePreset({
  id: 'luna-olive',
  name: 'Luna Olive Green',
  theme: luna,
  selection: { variant: 'olive', palette: 'olive' },
});
export const lunaSilver = defineThemePreset({
  id: 'luna-silver',
  name: 'Luna Silver',
  theme: luna,
  selection: { variant: 'silver', palette: 'silver' },
});
