/*
 * HeroUI: a soft, rounded look in the spirit of HeroUI — generous radii, filled/flat/bordered/
 * light button variants with a press-scale, tinted accent fills, and layered soft shadows.
 * Tokens are an original KGX expression; no HeroUI source or assets are copied.
 */

import {
  buttonContract,
  cardContract,
  inputContract,
  scrollbarContract,
  switchContract,
} from '@kgx/contracts';
import { SolidMaterial, colorToken, corners, insets, px, type ShadowSpec } from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import { defineComponentRecipe, extendTheme, slot, type PaletteSpec } from '@kgx/theme';
import { base } from '@kgx/theme-base';

const medium: readonly ShadowSpec[] = [
  { offsetX: 0, offsetY: 0, blurRadius: 15, color: colorToken('shadow', 0.06) },
  { offsetX: 0, offsetY: 2, blurRadius: 30, color: colorToken('shadow', 0.12) },
];
const solid = (token: Parameters<typeof colorToken>[0], alpha?: number): SolidMaterial =>
  new SolidMaterial(colorToken(token, alpha));

export const herouiButtonRecipe = defineRecipe({
  base: {
    layout: { alignItems: 'center', justifyContent: 'center', gap: px(8) },
    corners: corners(12, 'round'),
    typography: { fontFamily: 'sans', size: 14, weight: 500 },
    cursor: 'pointer',
    selectNone: true,
    transitionMs: 250,
    states: {
      pressed: { transform: { scale: 0.97 } },
      hover: { opacity: 0.9 },
      focus: { border: { width: 2, style: 'solid', color: colorToken('focusRing') } },
      disabled: { opacity: 0.5, cursor: 'not-allowed' },
    },
  },
  variants: {
    variant: {
      solid: { material: solid('accent'), typography: { color: colorToken('accentForeground') } },
      flat: { material: solid('accent', 0.2), typography: { color: colorToken('accent') } },
      bordered: {
        border: { width: 2, style: 'solid', color: colorToken('accent') },
        typography: { color: colorToken('accent') },
      },
      light: {
        typography: { color: colorToken('accent') },
        states: { hover: { material: solid('accent', 0.2) } },
      },
      shadow: {
        material: solid('accent'),
        shadows: medium,
        typography: { color: colorToken('accentForeground') },
      },
    },
    size: {
      sm: {
        layout: { height: px(32), padding: insets(0, 12) },
        corners: corners(8, 'round'),
        typography: { size: 12 },
      },
      md: { layout: { height: px(40), padding: insets(0, 16) } },
      lg: {
        layout: { height: px(48), padding: insets(0, 24) },
        corners: corners(14, 'round'),
        typography: { size: 16 },
      },
    },
  },
  defaultVariants: { variant: 'solid', size: 'md' },
});

const palette = (id: string, name: string, hue: number, chroma: number): PaletteSpec => ({
  id,
  name,
  neutral: { hue: 260, chroma: 0.004 },
  accent: { mode: 'chromatic', hue, chroma },
});

export const heroui = extendTheme(base, {
  id: 'heroui',
  name: 'HeroUI',
  geometry: {
    radii: { control: 12, field: 12, inset: 8, card: 14, panel: 20, pill: 999 },
    blur: { sm: 8, md: 16, lg: 24, glass: 16 },
    fontFamilies: {
      sans: 'Inter, ui-sans-serif, system-ui, sans-serif',
      mono: 'ui-monospace, monospace',
      display: 'Inter, ui-sans-serif, system-ui, sans-serif',
    },
  },
  palettes: {
    primary: palette('primary', 'Primary', 256, 0.2),
    secondary: palette('secondary', 'Secondary', 300, 0.2),
    success: palette('success', 'Success', 155, 0.17),
  },
  materials: {
    solid: { card: solid('card'), overlay: solid('surfaceElevated') },
    blurred: {
      overlay: new SolidMaterial(colorToken('surfaceElevated', 0.7)).withBlur(16),
      card: solid('card', 0.7),
    },
  },
  overlays: {
    plain: { scrim: { tint: [0, 0, 0], alpha: 0.5 } },
    blur: { scrim: { tint: [0, 0, 0], alpha: 0.3, blur: 8 } },
  },
  defaults: { palette: 'primary', appearance: 'light', material: 'solid', overlay: 'plain' },
  components: {
    ...defineComponentRecipe(buttonContract, {
      recipe: herouiButtonRecipe,
      intents: {
        variant: {
          plain: { variant: 'light' },
          glass: { variant: 'bordered' },
          filled: { variant: 'solid' },
        },
      },
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({
          corners: corners(14, 'round'),
          shadows: medium,
          layout: { padding: insets(12) },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(inputContract, {
      slots: {
        field: slot.style({
          corners: corners(12, 'round'),
          material: solid('surfaceSecondary'),
          layout: { height: px(40), padding: insets(0, 12) },
          states: {
            hover: { material: solid('surfaceHover') },
            focus: { border: { width: 2, color: colorToken('focusRing') } },
          },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(switchContract, {
      slots: {
        track: slot.style({ corners: corners(999, 'round'), material: solid('surfaceSecondary') }),
        thumb: slot.style({
          corners: corners(999, 'round'),
          material: solid('background'),
          shadows: medium,
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(scrollbarContract, {
      slots: {
        track: slot.style({
          corners: corners(999, 'round'),
          material: solid('surfaceSecondary', 0.35),
        }),
        thumb: slot.style({
          corners: corners(999, 'round'),
          material: solid('textSecondary', 0.44),
          shadows: medium,
        }),
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          hover: {
            thumb: slot.style({
              corners: corners(999, 'round'),
              material: solid('accent', 0.78),
              shadows: medium,
            }),
          },
          active: {
            thumb: slot.style({
              corners: corners(999, 'round'),
              material: solid('accent'),
              shadows: medium,
            }),
          },
        },
      },
    }),
  },
});
