/*
 * Metro: the 2012 Windows 8 design language — flat solid color, square geometry, no gradients,
 * glass, or shadows, light typography, and a strong accent. (Not Fluent: no acrylic, reveal, or
 * depth.) Accent palettes are original approximations; no Microsoft fonts or icons are bundled.
 */

import {
  buttonContract,
  cardContract,
  dialogContract,
  inputContract,
  scrollbarContract,
  switchContract,
  windowContract,
} from '@kgx/contracts';
import { SolidMaterial, colorToken, corners, insets, px, rgba, type ColorValue } from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import { defineComponentRecipe, extendTheme, slot, type PaletteSpec } from '@kgx/theme';
import { base, composeKit, surfaceScale } from '@kgx/theme-base';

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
  overrides: {
    light: surfaceScale({
      canvas: 0xffffff,
      surface: 0xffffff,
      inset: 0xeeeeee,
      ink: 0x111111,
      muted: 0x606060,
      outline: 0x666666,
      ...(id === 'cobalt' ? { accent: 0x006cbb, hover: 0x005797 } : {}),
    }),
    dark: surfaceScale({
      canvas: 0x000000,
      surface: 0x111111,
      inset: 0x242424,
      ink: 0xffffff,
      muted: 0xbbbbbb,
      outline: 0x989898,
      ...(id === 'cobalt' ? { accent: 0x0072c6, hover: 0x0067b2 } : {}),
    }),
  },
});

const block = (token: Parameters<typeof colorToken>[0]) =>
  slot.style({ corners: square, material: solid(colorToken(token)) });
const line = { width: 2, style: 'solid' as const, color: colorToken('controlBorderActive') };
const well = slot.style({
  corners: square,
  material: solid(colorToken('surface')),
  border: line,
  states: { focus: { border: { ...line, color: colorToken('focusRing') } } },
});
const panel = slot.style({
  corners: square,
  material: solid(colorToken('surfaceElevated')),
  border: line,
});
const active = slot.style({
  corners: square,
  material: solid(colorToken('accent')),
  typography: { color: colorToken('accentForeground') },
});
const item = slot.style({
  corners: square,
  states: {
    hover: { material: solid(colorToken('surfaceHover')) },
    pressed: { material: solid(colorToken('surfaceActive')) },
  },
});
const pivot = slot.style({
  corners: square,
  material: solid(colorToken('surface')),
  border: { width: 0, color: colorToken('accent'), sides: { bottom: { width: 3 } } },
});

export const metro = extendTheme(base, {
  id: 'metro',
  name: 'Retro Mosaic',
  family: 'metro',
  tokens: { desktop: { folder: 'tile', folderTint: -1, explorer: 'metro' } },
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
    ...composeKit({
      field: well,
      panel,
      bar: block('surfaceSecondary'),
      sidebar: block('surfaceSecondary'),
      trough: block('controlFill'),
      fill: active,
      knob: block('textPrimary'),
      indicator: pivot,
      tab: pivot,
      item,
      picked: active,
      separator: block('borderSubtle'),
      check: well,
      checked: active,
      scrollbarTrack: block('surfaceSecondary'),
      scrollbarThumb: block('textMuted'),
    }),
    ...defineComponentRecipe(dialogContract, {
      slots: {
        surface: panel,
        title: slot.style({ typography: { fontFamily: 'display', size: 24, weight: 400 } }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(buttonContract, {
      recipe: metroButtonRecipe,
      intents: { variant: { filled: { tone: 'accent' } } },
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({
          corners: square,
          material: solid(colorToken('surfaceSecondary')),
          border: { width: 0, color: colorToken('accent'), sides: { left: { width: 4 } } },
        }),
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
          material: solid(colorToken('surfaceSecondary')),
          border: { width: 2, color: colorToken('textPrimary') },
        }),
        thumb: slot.style({ corners: square, material: solid(colorToken('textPrimary')) }),
        decoration: slot.disabled,
      },
      variantSlots: { state: { on: { track: active, thumb: block('accentForeground') } } },
    }),
    ...defineComponentRecipe(windowContract, {
      variantSlots: {
        action: {
          close: {
            controls: slot.style({
              layout: { width: px(44), height: px(30) },
              corners: square,
              typography: { color: colorToken('accentForeground') },
              material: solid(colorToken('accent')),
              states: {
                hover: { material: solid(rgba(232, 17, 35)) },
                pressed: { material: solid(rgba(196, 15, 30)) },
              },
            }),
          },
        },
      },
      slots: {
        controls: slot.style({
          layout: { width: px(44), height: px(30) },
          corners: square,
          typography: { color: colorToken('accentForeground') },
          material: solid(colorToken('accent')),
          states: {
            hover: { material: solid(colorToken('accentHover')) },
            pressed: { opacity: 0.65 },
          },
        }),
        frame: slot.style({
          corners: square,
          material: solid(colorToken('surface')),
          border: { width: 1, style: 'solid', color: colorToken('accent') },
        }),
        titlebar: slot.style({
          material: solid(colorToken('accent')),
          layout: { height: px(32), padding: insets(0, 0, 0, 12) },
        }),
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
