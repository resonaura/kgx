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
} from '@kgx/contracts';
import { SolidMaterial, colorToken, corners, insets, px } from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import { defineComponentRecipe, defineTheme, defineTokens, slot } from '@kgx/theme';
import { baseKit } from './kit.js';
import { surfaceScale } from './scale.js';
export { composeKit, type KitLooks } from './compose.js';
export { rgb, surfaceScale } from './scale.js';

export const baseTokens = defineTokens({
  desktop: {
    folder: 'outline',
    folderTint: -1,
    explorer: 'default',
    taskPaneTop: -1,
    taskPaneBottom: -1,
    taskCardBody: -1,
    taskCardHeader: -1,
    taskCardInk: -1,
  },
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
    states: {
      ...focusRing,
      hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
      pressed: { material: new SolidMaterial(colorToken('surfaceActive')) },
      disabled: { opacity: 0.5 },
    },
  },
  variants: {
    variant: {
      filled: {
        material: new SolidMaterial(colorToken('accent')),
        typography: { color: colorToken('accentForeground') },
        states: {
          hover: { material: new SolidMaterial(colorToken('accentHover')) },
          pressed: { material: new SolidMaterial(colorToken('accentHover')), opacity: 0.9 },
        },
      },
      plain: { border: { width: 0, color: colorToken('border') } },
      glass: { material: new SolidMaterial(colorToken('controlFill')) },
    },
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
      overrides: {
        light: surfaceScale({
          canvas: 0xf6f7f9,
          surface: 0xffffff,
          inset: 0xeef0f4,
          ink: 0x171b23,
          muted: 0x546071,
          outline: 0x637487,
          accent: 0x29384e,
          hover: 0x374960,
        }),
        dark: surfaceScale({
          canvas: 0x101317,
          surface: 0x1a1e25,
          inset: 0x232a33,
          ink: 0xf0f3f7,
          muted: 0xb2bccb,
          outline: 0x92a5b9,
          accent: 0xd5dfea,
          onAccent: 0x111922,
          hover: 0xc6d0df,
        }),
      },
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
        placeholder: slot.style({ typography: { color: colorToken('placeholder') } }),
        field: slot.style({
          material: new SolidMaterial(colorToken('card')),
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
        title: slot.style({ typography: { weight: 600, color: colorToken('textPrimary') } }),
        surface: slot.style({
          material: new SolidMaterial(colorToken('surfaceElevated')),
          border: { width: 1, color: colorToken('border') },
          corners: square,
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(windowContract, {
      slots: {
        frame: slot.style({
          corners: square,
          border: { width: 1, color: colorToken('border') },
          material: new SolidMaterial(colorToken('surface')),
        }),
        titlebar: slot.style({
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          layout: { height: px(30) },
        }),
        caption: slot.style({ typography: { weight: 600, color: colorToken('textPrimary') } }),
        controls: slot.style({
          layout: { width: px(28), height: px(24) },
          corners: square,
          material: new SolidMaterial(colorToken('surface')),
          border: { width: 1, color: colorToken('border') },
          states: {
            hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
            pressed: { material: new SolidMaterial(colorToken('surfaceActive')) },
          },
        }),
        decoration: slot.disabled,
      },
    }),
    ...baseKit,
  },
});
