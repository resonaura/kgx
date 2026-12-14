/*
 * Metro: the 2012 Windows 8 design language — flat solid color, square geometry, no gradients,
 * glass, or shadows, light typography, and a strong accent. (Not Fluent: no acrylic, reveal, or
 * depth.) Accent palettes are original approximations; no Microsoft fonts or icons are bundled.
 */

import {
  buttonContract,
  cardContract,
  inputContract,
  scrollbarContract,
  switchContract,
  windowContract,
} from '@kgx/contracts';
import { SolidMaterial, colorToken, corners, insets, px, type ColorValue } from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import { defineComponentRecipe, extendTheme, slot, type PaletteSpec } from '@kgx/theme';
import { base } from '@kgx/theme-base';

const square = corners(0, 'round');
const solid = (color: ColorValue): SolidMaterial => new SolidMaterial(color);

export const metroButtonRecipe = defineRecipe({
  base: {
    layout: {
      height: px(32),
      padding: insets(0, 16),
      alignItems: 'center',
      justifyContent: 'center',
    },
    material: solid(colorToken('controlFill')),
    border: { width: 2, style: 'solid', color: colorToken('controlFill') },
    corners: square,
    typography: { fontFamily: 'sans', size: 15, weight: 400 },
    cursor: 'pointer',
    selectNone: true,
    states: {
      hover: { border: { width: 2, color: colorToken('textSecondary') } },
      pressed: {
        material: solid(colorToken('textPrimary')),
        textColor: colorToken('canvas'),
        transform: { scale: 0.98 },
      },
      focus: { border: { width: 2, style: 'dotted', color: colorToken('textPrimary') } },
    },
  },
  variants: {
    tone: {
      neutral: {},
      accent: {
        material: solid(colorToken('accent')),
        border: { width: 2, style: 'solid', color: colorToken('accent') },
        typography: { color: colorToken('accentForeground') },
      },
    },
  },
  defaultVariants: { tone: 'neutral' },
});

const accent = (id: string, name: string, hue: number, chroma: number): PaletteSpec => ({
  id,
  name,
  neutral: { hue: 0, chroma: 0 },
  accent: { mode: 'chromatic', hue, chroma },
});

export const metro = extendTheme(base, {
  id: 'metro',
  name: 'Metro',
  geometry: {
    radii: { control: 0, field: 0, inset: 0, card: 0, panel: 0, pill: 0 },
    blur: { sm: 0, md: 0, lg: 0, glass: 0 },
    fontFamilies: {
      sans: '"Segoe UI", "Selawik", "Open Sans", sans-serif',
      mono: 'Consolas, ui-monospace, monospace',
      display: '"Segoe UI Light", "Segoe UI", "Selawik", sans-serif',
    },
  },
  palettes: {
    cobalt: accent('cobalt', 'Cobalt', 255, 0.17),
    emerald: accent('emerald', 'Emerald', 150, 0.17),
    crimson: accent('crimson', 'Crimson', 20, 0.2),
    amber: accent('amber', 'Amber', 70, 0.17),
    violet: accent('violet', 'Violet', 300, 0.18),
  },
  materials: {
    solid: { control: solid(colorToken('controlFill')), tile: solid(colorToken('accent')) },
  },
  overlays: { plain: { scrim: { tint: [0, 0, 0], alpha: 0.6 } } },
  motion: {
    // Entrance: slide in from the right with a fast-out, long-settle curve.
    enter: {
      initial: { opacity: 0, x: 40 },
      animate: { opacity: 1, x: 0 },
      durationMs: 300,
      ease: [0.1, 0.9, 0.2, 1],
    },
  },
  defaults: { palette: 'cobalt', appearance: 'dark', material: 'solid', overlay: 'plain' },
  components: {
    ...defineComponentRecipe(buttonContract, {
      recipe: metroButtonRecipe,
      intents: { variant: { filled: { tone: 'accent' } } },
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({ corners: square, material: solid(colorToken('accent')) }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(inputContract, {
      slots: {
        field: slot.style({
          corners: square,
          border: { width: 2, color: colorToken('border') },
          states: { focus: { border: { width: 2, color: colorToken('accent') } } },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(switchContract, {
      slots: {
        track: slot.style({
          corners: square,
          border: { width: 2, color: colorToken('textPrimary') },
        }),
        thumb: slot.style({ corners: square, material: solid(colorToken('textPrimary')) }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(windowContract, {
      slots: {
        titlebar: slot.style({ material: solid(colorToken('accent')), layout: { height: px(32) } }),
        caption: slot.style({
          typography: { fontFamily: 'display', size: 15, color: colorToken('accentForeground') },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(scrollbarContract, {
      slots: {
        track: slot.style({
          corners: square,
          material: solid(colorToken('surfaceSecondary', 0.45)),
        }),
        thumb: slot.style({ corners: square, material: solid(colorToken('textMuted', 0.65)) }),
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          hover: { thumb: slot.style({ corners: square, material: solid(colorToken('accent')) }) },
          active: {
            thumb: slot.style({ corners: square, material: solid(colorToken('textPrimary')) }),
          },
        },
      },
    }),
  },
});
