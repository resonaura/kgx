/*
 * Aero: a 2007–2009 desktop family with Vista and Seven variants — translucent, blurred window
 * frames over the backdrop, glossy two-stop control gradients, and a cyan glow on focus. Built
 * from backdrop/gradient materials only; no Microsoft bitmaps or fonts are bundled. When
 * transparency is reduced, frames fall back to opaque tinted surfaces.
 */

import {
  buttonContract,
  cardContract,
  dialogContract,
  inputContract,
  progressContract,
  scrollbarContract,
  windowContract,
} from '@kgx/contracts';
import {
  BackdropMaterial,
  SolidMaterial,
  colorToken,
  mixColor,
  corners,
  insets,
  px,
  rgba,
  type ColorValue,
} from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import {
  defineComponentRecipe,
  defineThemePreset,
  extendTheme,
  slot,
  type MaterialContext,
} from '@kgx/theme';
import { base } from '@kgx/theme-base';
import { SEVEN, SEVEN_LIGHT } from './seven.js';

export { SEVEN } from './seven.js';

const black = rgba(0, 0, 0);

export const aeroButtonRecipe = defineRecipe({
  base: {
    layout: {
      height: px(23),
      padding: insets(0, 14),
      alignItems: 'center',
      justifyContent: 'center',
    },
    material: SEVEN.rest,
    border: { width: 1, style: 'solid', color: colorToken('controlBorderActive') },
    shadows: SEVEN.restShadows,
    corners: corners(3, 'round'),
    typography: { fontFamily: 'sans', size: 12 },
    cursor: 'default',
    selectNone: true,
    transitionMs: 200,
    states: {
      hover: { material: SEVEN.hover, border: { width: 1, color: SEVEN.hoverBorder } },
      pressed: {
        material: SEVEN.pressed,
        border: { width: 1, color: SEVEN.pressedBorder },
        shadows: SEVEN.pressedShadows,
      },
      focus: {
        material: SEVEN.hover,
        border: { width: 1, color: SEVEN.focusBorder },
        shadows: SEVEN.focusShadows,
        shadowPulse: SEVEN.focusPulse,
      },
      disabled: {
        material: new SolidMaterial(SEVEN.disabled),
        border: { width: 1, color: SEVEN.disabledBorder },
        textColor: SEVEN.disabledText,
      },
    },
  },
});

/** Frame glass tint differs per variant; Seven is clearer and less saturated than Vista. */
const frameGlass =
  (tint: ColorValue, tintOpacity: number) =>
  ({ reducedTransparency, appearance }: MaterialContext) => {
    const shade = appearance === 'dark' ? mixColor(tint, black, 0.65) : tint;
    return reducedTransparency
      ? new SolidMaterial(shade)
      : new BackdropMaterial(
          { blurRadius: 12, saturation: 1.4, tintColor: shade, tintOpacity },
          { fallbackColor: shade },
        );
  };

const vistaTint = rgba(89, 129, 176);
const sevenTint = SEVEN.sevenTint;

const frameSlot = slot.style({
  corners: { topLeft: 6, topRight: 6, bottomLeft: 6, bottomRight: 6, shape: 'round' },
  border: { width: 1, color: SEVEN.frameBorder },
  shadows: SEVEN.frameShadows,
});

export const aero = extendTheme(base, {
  id: 'aero',
  name: 'Aero',
  geometry: {
    radii: { control: 3, field: 2, inset: 2, card: 4, panel: 6, pill: 999 },
    blur: { sm: 6, md: 12, lg: 20, glass: 12 },
    fontFamilies: {
      sans: '"Segoe UI", Tahoma, sans-serif',
      mono: 'Consolas, "Courier New", monospace',
      display: '"Segoe UI", Tahoma, sans-serif',
    },
  },
  palettes: {
    sky: {
      id: 'sky',
      name: 'Sky',
      neutral: { hue: 240, chroma: 0.008 },
      accent: { mode: 'chromatic', hue: 245, chroma: 0.13 },
      overrides: { light: SEVEN_LIGHT },
    },
  },
  materials: {
    glass: {
      control: SEVEN.rest,
      surface: new SolidMaterial(colorToken('surface')),
      card: new SolidMaterial(colorToken('card')),
      frame: frameGlass(vistaTint, 0.45),
      overlay: frameGlass(vistaTint, 0.3),
    },
  },
  overlays: { dim: { scrim: { tint: [0, 0, 0], alpha: 0.35 } } },
  defaults: {
    variant: 'seven',
    palette: 'sky',
    appearance: 'light',
    material: 'glass',
    overlay: 'dim',
  },
  components: {
    ...defineComponentRecipe(buttonContract, {
      recipe: aeroButtonRecipe,
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({
          border: { width: 1, color: colorToken('border') },
          corners: corners(4, 'round'),
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(inputContract, {
      slots: {
        field: slot.style({
          border: SEVEN.field.rest,
          corners: corners(2, 'round'),
          states: {
            hover: { border: SEVEN.field.hover },
            focus: { border: SEVEN.field.focus },
            disabled: { border: SEVEN.field.disabled },
          },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(dialogContract, {
      slots: { surface: frameSlot, decoration: slot.disabled },
    }),
    ...defineComponentRecipe(windowContract, {
      slots: {
        frame: frameSlot,
        caption: slot.style({
          typography: { size: 12, color: colorToken('textPrimary'), shadows: SEVEN.captionGlow },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(progressContract, {
      slots: {
        track: slot.style({
          material: new SolidMaterial(colorToken('controlFill')),
          border: { width: 1, color: colorToken('controlBorderActive') },
          corners: corners(3, 'round'),
          layout: { height: px(15) },
        }),
        fill: slot.style({ material: new SolidMaterial(SEVEN.progressFill) }),
      },
    }),
    ...defineComponentRecipe(scrollbarContract, {
      slots: {
        track: slot.style({
          material: new SolidMaterial(colorToken('surfaceSecondary', 0.45)),
          border: { width: 1, color: colorToken('controlBorderActive', 0.35) },
          corners: corners(999, 'round'),
        }),
        thumb: slot.style({
          material: SEVEN.rest,
          border: { width: 1, color: colorToken('controlBorderActive') },
          corners: corners(999, 'round'),
        }),
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          hover: {
            thumb: slot.style({
              material: SEVEN.hover,
              border: { width: 1, color: SEVEN.hoverBorder },
              corners: corners(999, 'round'),
              shadows: SEVEN.focusShadows,
            }),
          },
          active: {
            thumb: slot.style({
              material: SEVEN.pressed,
              border: { width: 1, color: SEVEN.pressedBorder },
              corners: corners(999, 'round'),
              shadows: SEVEN.pressedShadows,
            }),
          },
        },
      },
    }),
  },
  variants: {
    vista: { materials: { glass: { frame: frameGlass(vistaTint, 0.5) } } },
    seven: { materials: { glass: { frame: frameGlass(sevenTint, 0.35) } } },
  },
});

export const aeroVista = defineThemePreset({
  id: 'aero-vista',
  name: 'Aero (Vista)',
  theme: aero,
  selection: { variant: 'vista' },
});
export const aeroSeven = defineThemePreset({
  id: 'aero-seven',
  name: 'Aero (Seven)',
  theme: aero,
  selection: { variant: 'seven' },
});
/** Aero Dark is a preset — a selection over the same theme — not a separate theme. */
export const aeroDark = defineThemePreset({
  id: 'aero-dark',
  name: 'Aero Dark',
  theme: aero,
  selection: { variant: 'seven', appearance: 'dark' },
});
