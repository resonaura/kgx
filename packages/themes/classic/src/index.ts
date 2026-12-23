/*
 * Classic: a 1990s desktop family with Windows 95, 98, and 2000 variants, built only from data —
 * flat face color, square corners, and two-tone bevels drawn as inset shadows. It ships no
 * Microsoft bitmaps, icons, sounds, or fonts; font stacks only name families the host may have.
 */

import {
  buttonContract,
  cardContract,
  dialogContract,
  inputContract,
  windowContract,
} from '@kgx/contracts';
import {
  GradientMaterial,
  SolidMaterial,
  colorToken,
  corners,
  insets,
  px,
  type ColorValue,
  type ShadowSpec,
} from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import { defineComponentRecipe, defineThemePreset, extendTheme, slot } from '@kgx/theme';
import { base } from '@kgx/theme-base';
import { classicKit } from './kit.js';
import { CLASSIC_PALETTES, STANDARD_2000_PALETTE } from './palettes.js';

export { CLASSIC_PALETTES, classicPalette, classicTokens, type ClassicColors } from './palettes.js';
export { CLASSIC_SCHEMES, type ClassicScheme } from './schemes.js';

// Every colour is a token so palettes (schemes) restyle the whole family; see palettes.ts.
const face = colorToken('surface');
const highlight = colorToken('materialRim');
const light = colorToken('borderSubtle');
const shadow = colorToken('border');
const darkShadow = colorToken('materialEdge');
const well = colorToken('surfaceSecondary');
const title = colorToken('accent');
const titleEnd = colorToken('accentHover');
const titleText = colorToken('accentForeground');
const square = corners(0, 'round');

const edge = (x: number, y: number, color: ColorValue): ShadowSpec => ({
  offsetX: x,
  offsetY: y,
  blurRadius: 0,
  color,
  inset: true,
});

/** Two-pixel raised bevel: light top-left, dark bottom-right. */
export const raised: readonly ShadowSpec[] = [
  edge(1, 1, highlight),
  edge(-1, -1, darkShadow),
  edge(2, 2, light),
  edge(-2, -2, shadow),
];
/** Pressed buttons and sunken fields swap the two tones. */
export const sunken: readonly ShadowSpec[] = [
  edge(1, 1, shadow),
  edge(-1, -1, highlight),
  edge(2, 2, darkShadow),
  edge(-2, -2, light),
];

export const classicButtonRecipe = defineRecipe({
  base: {
    layout: {
      height: px(23),
      padding: insets(0, 12),
      alignItems: 'center',
      justifyContent: 'center',
    },
    material: new SolidMaterial(face),
    corners: square,
    shadows: raised,
    typography: { fontFamily: 'sans', size: 11, weight: 400, color: colorToken('textPrimary') },
    cursor: 'default',
    selectNone: true,
    states: {
      pressed: { shadows: sunken, transform: { translateX: 1, translateY: 1 } },
      focus: { border: { width: 1, style: 'dotted', color: colorToken('focusRing') } },
      disabled: { textColor: shadow },
    },
  },
  variants: {
    emphasis: {
      normal: {},
      default: { border: { width: 1, style: 'solid', color: darkShadow } },
    },
  },
  defaultVariants: { emphasis: 'normal' },
});

const titlebar = (from: ColorValue, to: ColorValue) =>
  slot.style({
    material: new GradientMaterial(
      [
        { offset: 0, color: from },
        { offset: 1, color: to },
      ],
      90,
    ),
    layout: { height: px(18), padding: insets(0, 3) },
    typography: { weight: 700, size: 11, color: titleText },
  });

export const classic = extendTheme(base, {
  id: 'classic',
  name: 'Retro Rivet',
  family: 'classic',
  tokens: { desktop: { folder: 'pixel', folderTint: 0xffd564, explorer: 'classic' } },
  geometry: {
    radii: { control: 0, field: 0, inset: 0, card: 0, panel: 0, pill: 0 },
    blur: { sm: 0, md: 0, lg: 0, glass: 0 },
    fontFamilies: {
      sans: '"MS Sans Serif", "Microsoft Sans Serif", Tahoma, Arial, sans-serif',
      mono: '"Courier New", monospace',
      display: '"MS Sans Serif", Tahoma, sans-serif',
    },
  },
  palettes: CLASSIC_PALETTES,
  materials: {
    solid: {
      control: new SolidMaterial(face),
      surface: new SolidMaterial(face),
      card: new SolidMaterial(face),
      overlay: new SolidMaterial(face),
      field: new SolidMaterial(well),
    },
  },
  overlays: { plain: { scrim: null } },
  defaults: {
    variant: '98',
    palette: 'standard',
    appearance: 'light',
    material: 'solid',
    overlay: 'plain',
  },
  components: {
    ...defineComponentRecipe(buttonContract, {
      recipe: classicButtonRecipe,
      // A filled (primary) button is the default button: the dark outer frame.
      intents: { variant: { filled: { emphasis: 'default' } } },
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({ shadows: raised, corners: square }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(inputContract, {
      slots: {
        field: slot.style({
          material: new SolidMaterial(well),
          shadows: sunken,
          corners: square,
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(dialogContract, {
      slots: {
        surface: slot.style({ shadows: raised, corners: square }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(windowContract, {
      slots: {
        controls: slot.style({
          layout: { width: px(16), height: px(14) },
          material: new SolidMaterial(face),
          corners: square,
          shadows: raised,
          typography: { color: colorToken('textPrimary') },
          states: { pressed: { shadows: sunken, transform: { translateX: 1, translateY: 1 } } },
        }),
        frame: slot.style({
          material: new SolidMaterial(face),
          shadows: raised,
          corners: square,
          border: { width: 1, style: 'solid', color: darkShadow },
        }),
        titlebar: titlebar(title, title),
        caption: slot.style({ typography: { weight: 700, size: 11, color: titleText } }),
        decoration: slot.disabled,
      },
    }),
    ...classicKit({
      face,
      well,
      selection: title,
      selectionText: titleText,
      raised,
      sunken,
      square,
    }),
  },
  variants: {
    '95': {
      components: defineComponentRecipe(windowContract, {
        slots: { titlebar: titlebar(title, title) },
      }),
    },
    '98': {
      components: defineComponentRecipe(windowContract, {
        slots: { titlebar: titlebar(title, titleEnd) },
      }),
    },
    '2000': {
      palettes: { standard: STANDARD_2000_PALETTE },
      components: defineComponentRecipe(windowContract, {
        slots: { titlebar: titlebar(title, titleEnd) },
      }),
    },
  },
  accessibility: {
    highContrast: {
      components: defineComponentRecipe(buttonContract, {
        slots: { surface: slot.style({ border: { width: 2, style: 'solid', color: darkShadow } }) },
      }),
    },
  },
});

export const classic95 = defineThemePreset({
  id: 'classic-95',
  name: 'Pewter',
  theme: classic,
  selection: { variant: '95' },
});
export const classic98 = defineThemePreset({
  id: 'classic-98',
  name: 'Mist',
  theme: classic,
  selection: { variant: '98' },
});
export const classic2000 = defineThemePreset({
  id: 'classic-2000',
  name: 'Slate',
  theme: classic,
  selection: { variant: '2000' },
});
