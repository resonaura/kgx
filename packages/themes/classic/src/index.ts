/*
 * Classic: a 1990s desktop family with Windows 95, 98, and 2000 variants, built only from data —
 * flat face color, square corners, and two-tone bevels drawn as inset shadows. It ships no
 * Microsoft bitmaps, icons, sounds, or fonts; font stacks only name families the host may have.
 */

import {
  buttonContract,
  cardContract,
  checkboxContract,
  dialogContract,
  inputContract,
  windowContract,
} from '@kazumigx/contracts';
import {
  GradientMaterial,
  SolidMaterial,
  corners,
  insets,
  px,
  rgba,
  type ColorValue,
  type ShadowSpec,
} from '@kazumigx/ir';
import { defineRecipe } from '@kazumigx/styles';
import { defineComponentRecipe, defineThemePreset, extendTheme, slot } from '@kazumigx/theme';
import { base } from '@kazumigx/theme-base';
import { classicKit } from './kit.js';

const face = rgba(192, 192, 192);
const highlight = rgba(255, 255, 255);
const light = rgba(223, 223, 223);
const shadow = rgba(128, 128, 128);
const darkShadow = rgba(0, 0, 0);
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
    typography: { fontFamily: 'sans', size: 11, weight: 400 },
    cursor: 'default',
    selectNone: true,
    states: {
      pressed: { shadows: sunken, transform: { translateX: 1, translateY: 1 } },
      focus: { border: { width: 1, style: 'dotted', color: darkShadow } },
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
    typography: { weight: 700, size: 11, color: highlight },
  });

const navy = rgba(0, 0, 128);

export const classic = extendTheme(base, {
  id: 'classic',
  name: 'Classic',
  geometry: {
    radii: { control: 0, field: 0, inset: 0, card: 0, panel: 0, pill: 0 },
    blur: { sm: 0, md: 0, lg: 0, glass: 0 },
    fontFamilies: {
      sans: '"MS Sans Serif", "Microsoft Sans Serif", Tahoma, Arial, sans-serif',
      mono: '"Courier New", monospace',
      display: '"MS Sans Serif", Tahoma, sans-serif',
    },
  },
  palettes: {
    standard: {
      id: 'standard',
      name: 'Standard',
      neutral: { hue: 0, chroma: 0 },
      accent: { mode: 'chromatic', hue: 264, chroma: 0.19 },
      overrides: {
        light: {
          surface: face,
          card: face,
          controlFill: face,
          canvas: rgba(0, 128, 128),
          accent: navy,
        },
      },
    },
  },
  materials: {
    solid: {
      control: new SolidMaterial(face),
      surface: new SolidMaterial(face),
      card: new SolidMaterial(face),
      overlay: new SolidMaterial(face),
      field: new SolidMaterial(highlight),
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
          material: new SolidMaterial(highlight),
          shadows: sunken,
          corners: square,
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(checkboxContract, {
      slots: {
        box: slot.style({
          material: new SolidMaterial(highlight),
          shadows: sunken,
          corners: square,
        }),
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
        frame: slot.style({ material: new SolidMaterial(face), shadows: raised, corners: square }),
        titlebar: titlebar(navy, navy),
        decoration: slot.disabled,
      },
    }),
    ...classicKit({
      face,
      well: highlight,
      selection: navy,
      selectionText: highlight,
      raised,
      sunken,
      square,
    }),
  },
  variants: {
    '95': {
      components: defineComponentRecipe(windowContract, {
        slots: { titlebar: titlebar(navy, navy) },
      }),
    },
    '98': {
      components: defineComponentRecipe(windowContract, {
        slots: { titlebar: titlebar(navy, rgba(16, 132, 208)) },
      }),
    },
    '2000': {
      palettes: {
        standard: {
          id: 'standard',
          name: 'Standard',
          neutral: { hue: 70, chroma: 0.008 },
          accent: { mode: 'chromatic', hue: 258, chroma: 0.16 },
          overrides: {
            light: {
              surface: rgba(212, 208, 200),
              card: rgba(212, 208, 200),
              controlFill: rgba(212, 208, 200),
            },
          },
        },
      },
      components: defineComponentRecipe(windowContract, {
        slots: { titlebar: titlebar(rgba(10, 36, 106), rgba(166, 202, 240)) },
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
  name: 'Classic 95',
  theme: classic,
  selection: { variant: '95' },
});
export const classic98 = defineThemePreset({
  id: 'classic-98',
  name: 'Classic 98',
  theme: classic,
  selection: { variant: '98' },
});
export const classic2000 = defineThemePreset({
  id: 'classic-2000',
  name: 'Classic 2000',
  theme: classic,
  selection: { variant: '2000' },
});
