/*
 * shadcn: a neutral, border-first look in the spirit of shadcn/ui — zinc neutrals, 8px radii,
 * hairline borders, a subtle single shadow, and a soft focus ring. Tokens are an original KGX
 * expression; no shadcn/ui source is copied (it is a copy-in component collection, not a dependency).
 */

import {
  buttonContract,
  cardContract,
  dialogContract,
  inputContract,
  scrollbarContract,
} from '@kgx/contracts';
import { SolidMaterial, colorToken, corners, insets, px, type ShadowSpec } from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import { defineComponentRecipe, extendTheme, slot, type PaletteSpec } from '@kgx/theme';
import { base } from '@kgx/theme-base';

const radius = corners(8, 'round');
const xs: readonly ShadowSpec[] = [
  { offsetX: 0, offsetY: 1, blurRadius: 2, color: colorToken('shadow', 0.05) },
];
const ring = { width: 3, style: 'solid' as const, color: colorToken('focusRing') };

export const shadcnButtonRecipe = defineRecipe({
  base: {
    layout: { alignItems: 'center', justifyContent: 'center', gap: px(8) },
    corners: radius,
    typography: { fontFamily: 'sans', size: 14, weight: 500 },
    cursor: 'pointer',
    selectNone: true,
    transitionMs: 150,
    states: { focus: { border: ring }, disabled: { opacity: 0.5, cursor: 'not-allowed' } },
  },
  variants: {
    variant: {
      default: {
        material: new SolidMaterial(colorToken('textPrimary')),
        typography: { color: colorToken('canvas') },
        shadows: xs,
      },
      secondary: { material: new SolidMaterial(colorToken('surfaceSecondary')) },
      outline: {
        material: new SolidMaterial(colorToken('background')),
        border: { width: 1, style: 'solid', color: colorToken('border') },
        shadows: xs,
      },
      ghost: { states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } } },
      destructive: {
        material: new SolidMaterial(colorToken('critical')),
        typography: { color: colorToken('criticalForeground') },
      },
    },
    size: {
      sm: { layout: { height: px(32), padding: insets(0, 12) } },
      default: { layout: { height: px(36), padding: insets(0, 16) } },
      lg: { layout: { height: px(40), padding: insets(0, 24) } },
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

const zinc: PaletteSpec = {
  id: 'zinc',
  name: 'Zinc',
  neutral: { hue: 286, chroma: 0.006 },
  accent: { mode: 'monochrome' },
};

export const shadcn = extendTheme(base, {
  id: 'shadcn',
  name: 'shadcn',
  geometry: {
    radii: { control: 8, field: 8, inset: 6, card: 12, panel: 12, pill: 999 },
    blur: { sm: 4, md: 8, lg: 12, glass: 8 },
    fontFamilies: {
      sans: 'Geist, Inter, ui-sans-serif, system-ui, sans-serif',
      mono: '"Geist Mono", ui-monospace, monospace',
      display: 'Geist, Inter, ui-sans-serif, system-ui, sans-serif',
    },
  },
  palettes: {
    zinc,
    slate: { ...zinc, id: 'slate', name: 'Slate', neutral: { hue: 257, chroma: 0.015 } },
    stone: { ...zinc, id: 'stone', name: 'Stone', neutral: { hue: 56, chroma: 0.006 } },
  },
  overlays: { plain: { scrim: { tint: [0, 0, 0], alpha: 0.5 } } },
  defaults: { palette: 'zinc', appearance: 'light', material: 'solid', overlay: 'plain' },
  components: {
    ...defineComponentRecipe(buttonContract, {
      recipe: shadcnButtonRecipe,
      intents: {
        variant: {
          plain: { variant: 'ghost' },
          glass: { variant: 'outline' },
          filled: { variant: 'default' },
        },
        tone: { critical: { variant: 'destructive' } },
        size: { md: { size: 'default' } },
      },
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({
          corners: corners(12, 'round'),
          border: { width: 1, color: colorToken('border') },
          shadows: xs,
          layout: { padding: insets(24) },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(inputContract, {
      slots: {
        field: slot.style({
          corners: radius,
          border: { width: 1, color: colorToken('border') },
          shadows: xs,
          layout: { height: px(36), padding: insets(4, 12) },
          states: { focus: { border: ring } },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(dialogContract, {
      slots: {
        surface: slot.style({ corners: radius, border: { width: 1, color: colorToken('border') } }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(scrollbarContract, {
      slots: {
        track: slot.style({ corners: corners(999, 'round') }),
        thumb: slot.style({
          corners: corners(999, 'round'),
          material: new SolidMaterial(colorToken('textMuted', 0.45)),
        }),
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          hover: {
            thumb: slot.style({
              corners: corners(999, 'round'),
              material: new SolidMaterial(colorToken('textSecondary', 0.62)),
            }),
          },
          active: {
            thumb: slot.style({
              corners: corners(999, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.78)),
            }),
          },
        },
      },
    }),
  },
});
