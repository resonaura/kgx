/*
 * Luna: a 2001-era desktop family with Blue, Olive, and Silver color schemes — rounded window
 * caps, glossy vertical gradients, and soft-cornered buttons — expressed purely as gradients,
 * borders, and corner radii. No Microsoft bitmaps, glyphs, or fonts are bundled.
 */

import {
  buttonContract,
  cardContract,
  checkboxContract,
  inputContract,
  progressContract,
  scrollbarContract,
  tabsContract,
  windowContract,
} from '@kgx/contracts';
import {
  GradientMaterial,
  SolidMaterial,
  corners,
  insets,
  px,
  rgba,
  type ColorValue,
  type GradientStop,
} from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import {
  defineComponentRecipe,
  defineThemePreset,
  extendTheme,
  slot,
  type PaletteSpec,
  type ThemeLayer,
} from '@kgx/theme';
import { base } from '@kgx/theme-base';
import { XP, xpSlots } from './xp.js';

export { XP } from './xp.js';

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
    material: XP.buttonFace,
    border: { width: 1, style: 'solid', color: XP.buttonBorder },
    corners: corners(3, 'round'),
    typography: { fontFamily: 'sans', size: 11 },
    cursor: 'default',
    selectNone: true,
    transitionMs: 80,
    states: {
      hover: { shadows: XP.buttonHover },
      pressed: { material: XP.buttonPressed },
      focus: { shadows: XP.buttonFocus },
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
  /** Caption gradient, top to bottom; Blue takes XP.css's caption and frame instead. */
  readonly caption?: readonly ColorValue[];
  readonly face: ColorValue;
}

const SCHEMES: readonly Scheme[] = [
  {
    id: 'blue',
    name: 'Blue',
    hue: 262,
    chroma: 0.17,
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

/** A scheme variant re-skins the caption and picks its palette by default. Blue is measured
 *  from XP.css; Olive Green and Silver share its caption geometry with their own gradients. */
const schemeLayer = (s: Scheme): ThemeLayer => ({
  defaults: { palette: s.id },
  components: defineComponentRecipe(windowContract, {
    slots: s.caption
      ? { titlebar: xpSlots.titlebarWith(vertical(...s.caption)) }
      : { frame: xpSlots.frame, titlebar: xpSlots.titlebar },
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
      control: XP.buttonFace,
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
        surface: xpSlots.card,
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(checkboxContract, { slots: { box: xpSlots.checkbox } }),
    ...defineComponentRecipe(progressContract, {
      slots: { track: xpSlots.progressTrack, fill: xpSlots.progressFill },
    }),
    ...defineComponentRecipe(tabsContract, {
      slots: { track: xpSlots.tabsTrack, indicator: xpSlots.tabsIndicator },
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
    ...defineComponentRecipe(scrollbarContract, {
      slots: {
        track: xpSlots.scrollbarTrack,
        thumb: xpSlots.scrollbarThumb,
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          hover: { thumb: xpSlots.scrollbarThumbHover },
          active: { thumb: xpSlots.scrollbarThumbHover },
        },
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
