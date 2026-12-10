/*
 * Aero: a 2007–2009 desktop family with Vista and Seven variants — translucent, blurred window
 * frames over the backdrop, glossy two-stop control gradients, and a soft glow on hover. Built
 * from backdrop/gradient materials only; no Microsoft bitmaps or fonts are bundled. When
 * transparency is reduced, frames fall back to opaque tinted surfaces.
 */

import {
  buttonContract,
  cardContract,
  dialogContract,
  inputContract,
  windowContract,
} from '@kazumigx/contracts';
import {
  BackdropMaterial,
  GradientMaterial,
  SolidMaterial,
  colorToken,
  mixColor,
  corners,
  insets,
  px,
  rgba,
  type ColorValue,
} from '@kazumigx/ir';
import { defineRecipe } from '@kazumigx/styles';
import {
  defineComponentRecipe,
  defineThemePreset,
  extendTheme,
  slot,
  type MaterialContext,
} from '@kazumigx/theme';
import { base } from '@kazumigx/theme-base';

/** Glossy control face: bright upper half, a hard break, then a deeper lower half. */
const gloss = (
  top: ColorValue,
  mid: ColorValue,
  low: ColorValue,
  bottom: ColorValue,
): GradientMaterial =>
  new GradientMaterial(
    [
      { offset: 0, color: top },
      { offset: 0.49, color: mid },
      { offset: 0.5, color: low },
      { offset: 1, color: bottom },
    ],
    180,
  );

/** Resting face derives from palette tokens, so the same recipe serves light and Aero Dark. */
const fill = colorToken('controlFill');
const white = rgba(255, 255, 255);
const black = rgba(0, 0, 0);
const restingGloss = gloss(
  mixColor(fill, white, 0.55),
  mixColor(fill, white, 0.4),
  mixColor(fill, black, 0.02),
  mixColor(fill, black, 0.1),
);

const glow = (color: ColorValue) => [{ offsetX: 0, offsetY: 0, blurRadius: 6, color }];

export const aeroButtonRecipe = defineRecipe({
  base: {
    layout: {
      height: px(23),
      padding: insets(0, 14),
      alignItems: 'center',
      justifyContent: 'center',
    },
    material: restingGloss,
    border: { width: 1, style: 'solid', color: colorToken('controlBorderActive') },
    corners: corners(3, 'round'),
    typography: { fontFamily: 'sans', size: 12 },
    cursor: 'default',
    selectNone: true,
    transitionMs: 200,
    states: {
      hover: {
        material: gloss(
          rgba(234, 246, 253),
          rgba(217, 240, 252),
          rgba(190, 230, 253),
          rgba(167, 217, 245),
        ),
        border: { width: 1, color: rgba(60, 127, 177) },
        shadows: glow(rgba(130, 200, 255, 0.5)),
      },
      pressed: {
        material: gloss(
          rgba(229, 244, 252),
          rgba(196, 229, 246),
          rgba(152, 209, 239),
          rgba(104, 179, 219),
        ),
        border: { width: 1, color: rgba(44, 98, 139) },
      },
      focus: { border: { width: 1, color: rgba(60, 127, 177) } },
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
const sevenTint = rgba(110, 150, 196);

const frameSlot = (opaque: boolean) =>
  slot.style({
    corners: { topLeft: 6, topRight: 6, bottomLeft: 6, bottomRight: 6, shape: 'round' },
    border: { width: 1, color: rgba(0, 0, 0, 0.55) },
    shadows: [
      {
        offsetX: 0,
        offsetY: 0,
        blurRadius: 0,
        spreadRadius: 1,
        color: rgba(255, 255, 255, 0.45),
        inset: true,
      },
      { offsetX: 0, offsetY: 8, blurRadius: 24, color: rgba(0, 0, 0, opaque ? 0.3 : 0.45) },
    ],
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
    },
  },
  materials: {
    glass: {
      control: restingGloss,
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
          border: { width: 1, color: rgba(171, 173, 179) },
          corners: corners(2, 'round'),
          states: { hover: { border: { width: 1, color: rgba(87, 148, 191) } } },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(dialogContract, {
      slots: { surface: frameSlot(false), decoration: slot.disabled },
    }),
    ...defineComponentRecipe(windowContract, {
      slots: {
        frame: frameSlot(false),
        caption: slot.style({ typography: { size: 12, color: colorToken('textPrimary') } }),
        decoration: slot.disabled,
      },
    }),
  },
  variants: {
    vista: { materials: { glass: { frame: frameGlass(vistaTint, 0.5) } } },
    seven: { materials: { glass: { frame: frameGlass(sevenTint, 0.35) } } },
  },
  accessibility: {
    reducedTransparency: {
      components: {
        ...defineComponentRecipe(windowContract, { slots: { frame: frameSlot(true) } }),
        ...defineComponentRecipe(dialogContract, { slots: { surface: frameSlot(true) } }),
      },
    },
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
