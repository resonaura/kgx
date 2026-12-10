/*
 * Base: the neutral foundation for custom themes. It keeps only what components need to be usable
 * and accessible — visible borders, a focus ring, hit targets — and deliberately ships no glass,
 * blur, glow, gradients, rounded corners, brand color, decorative shadows, or icons.
 * Decoration slots are explicitly disabled (null), so nothing decorative is instantiated.
 */

import {
  buttonContract,
  cardContract,
  dialogContract,
  inputContract,
  switchContract,
  windowContract,
} from '@kazumigx/contracts';
import { SolidMaterial, colorToken, corners, insets, px } from '@kazumigx/ir';
import { defineRecipe } from '@kazumigx/styles';
import { defineComponentRecipe, defineTheme, defineTokens, slot } from '@kazumigx/theme';
import { baseKit } from './kit.js';

export const baseTokens = defineTokens({
  control: {
    height: { sm: 28, md: 32, lg: 40 },
    paddingX: { sm: 10, md: 12, lg: 14 },
    fontSize: { sm: 13, md: 13, lg: 14 },
  },
  focus: { width: 2 },
  hitTarget: { min: 24 },
});

const square = corners(0, 'round');
const focusRing = {
  focus: { border: { width: 2, style: 'solid' as const, color: colorToken('focusRing') } },
};

export const baseButtonRecipe = defineRecipe({
  base: {
    layout: {
      display: 'inline-flex',
      direction: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: px(6),
    },
    border: { width: 1, style: 'solid', color: colorToken('border') },
    corners: square,
    typography: { fontFamily: 'sans', weight: 500 },
    cursor: 'pointer',
    selectNone: true,
    states: focusRing,
  },
  variants: {
    size: {
      sm: { layout: { height: px(28), padding: insets(0, 10) }, typography: { size: 13 } },
      md: { layout: { height: px(32), padding: insets(0, 12) }, typography: { size: 13 } },
      lg: { layout: { height: px(40), padding: insets(0, 14) }, typography: { size: 14 } },
    },
  },
  defaultVariants: { size: 'md' },
});

export const base = defineTheme({
  id: 'base',
  name: 'Base',
  tokens: baseTokens,
  geometry: {
    radii: { control: 0, field: 0, inset: 0, card: 0, panel: 0, pill: 0 },
    blur: { sm: 0, md: 0, lg: 0, glass: 0 },
    fontFamilies: {
      sans: 'system-ui, sans-serif',
      mono: 'ui-monospace, monospace',
      display: 'system-ui, sans-serif',
    },
  },
  palettes: {
    neutral: {
      id: 'neutral',
      name: 'Neutral',
      neutral: { hue: 0, chroma: 0 },
      accent: { mode: 'monochrome' },
    },
  },
  materials: {
    solid: {
      control: new SolidMaterial(colorToken('controlFill')),
      surface: new SolidMaterial(colorToken('surface')),
      card: new SolidMaterial(colorToken('card')),
      overlay: new SolidMaterial(colorToken('surfaceElevated')),
    },
  },
  overlays: { plain: { scrim: { tint: [0, 0, 0], alpha: 0.4 } } },
  density: {
    comfortable: { scale: 1, minHitTarget: 24 },
    compact: { scale: 0.85, minHitTarget: 24 },
    touch: { scale: 1.25, minHitTarget: 44 },
  },
  defaults: {
    palette: 'neutral',
    appearance: 'light',
    material: 'solid',
    overlay: 'plain',
    density: 'comfortable',
  },
  components: {
    ...defineComponentRecipe(buttonContract, {
      recipe: baseButtonRecipe,
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({ border: { width: 1, color: colorToken('border') }, corners: square }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(inputContract, {
      slots: {
        field: slot.style({
          border: { width: 1, color: colorToken('border') },
          corners: square,
          states: focusRing,
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(switchContract, { slots: { decoration: slot.disabled } }),
    ...defineComponentRecipe(dialogContract, {
      slots: {
        surface: slot.style({
          material: new SolidMaterial(colorToken('surfaceElevated')),
          border: { width: 1, color: colorToken('border') },
          corners: square,
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(windowContract, { slots: { decoration: slot.disabled } }),
    ...baseKit,
  },
});
