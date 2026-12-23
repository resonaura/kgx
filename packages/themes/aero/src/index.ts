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
import { base, composeKit, rgb, surfaceScale } from '@kgx/theme-base';
import { SEVEN, SEVEN_LIGHT, stops } from './seven.js';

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
  (tint: ColorValue, tintOpacity: number, blurRadius = 14, saturation = 1.5) =>
  ({ reducedTransparency, appearance }: MaterialContext) => {
    const shade = appearance === 'dark' ? mixColor(tint, black, 0.65) : tint;
    return reducedTransparency
      ? new SolidMaterial(shade)
      : new BackdropMaterial(
          { blurRadius, saturation, tintColor: shade, tintOpacity },
          { fallbackColor: shade },
        );
  };

const vistaTint = rgba(89, 129, 176);
const sevenTint = SEVEN.sevenTint;

function scheme(
  id: string,
  name: string,
  sky: number,
  accent: number,
  night: number,
  chrome: number,
  blue: number,
) {
  return {
    id,
    name,
    neutral: { hue: 240, chroma: 0.008 },
    accent: {
      mode: 'chromatic' as const,
      hue: id === 'dusk' ? 272 : id === 'lagoon' ? 229 : 245,
      chroma: 0.13,
    },
    overrides: {
      light: {
        ...surfaceScale({
          canvas: sky,
          surface: 0xffffff,
          inset: 0xf1f6fc,
          ink: 0x172b44,
          muted: 0x445a76,
          outline: 0x396ea1,
          accent,
        }),
        ...SEVEN_LIGHT,
        materialTop: rgb(0xffffff),
        materialBottom: rgb(sky),
        controlFillHover: rgb(0xeaf6fd),
        controlFillActive: rgb(0x98d1ef),
        materialRim: rgba(255, 255, 255, 0.8),
      },
      dark: {
        ...surfaceScale({
          canvas: night,
          surface: 0x0c131e,
          inset: chrome,
          ink: 0xe7f3ff,
          muted: 0xb6d2ef,
          outline: 0x79b8fa,
          accent: blue,
        }),
        controlFill: rgb(0x36485a),
        materialTop: rgb(0x3e5265),
        materialBottom: rgb(chrome),
        controlFillHover: rgb(0x27506c),
        controlFillActive: rgb(0x105581),
        materialRim: rgba(219, 245, 255, 0.26),
      },
    },
  };
}
const edge = { width: 1, style: 'solid' as const, color: colorToken('controlBorderActive') };
const well = slot.style({
  corners: corners(2),
  border: SEVEN.field.rest,
  material: new SolidMaterial(colorToken('card')),
  states: { focus: { border: SEVEN.field.focus } },
});
const panel = slot.style({
  corners: corners(4),
  border: edge,
  material: new SolidMaterial(colorToken('surfaceElevated')),
  shadows: SEVEN.frameShadows,
});
const gloss = slot.style({
  material: SEVEN.rest,
  corners: corners(3),
  border: edge,
  shadows: SEVEN.restShadows,
  states: {
    hover: { material: SEVEN.hover, border: { ...edge, color: SEVEN.hoverBorder } },
    pressed: { material: SEVEN.pressed, shadows: SEVEN.pressedShadows },
  },
});
const top = colorToken('materialTop'),
  bottom = colorToken('materialBottom');
const strip = slot.style({
  material: stops(
    [0, top],
    [0.48, mixColor(top, bottom, 0.55)],
    [0.5, bottom],
    [1, mixColor(bottom, top, 0.22)],
  ),
  corners: corners(3),
  border: { ...edge, color: colorToken('borderSubtle') },
});
const aeroTitleGlass = slot.style({
  material: stops(
    [0, rgba(255, 255, 255, 0.34)],
    [0.44, rgba(255, 255, 255, 0.1)],
    [0.45, rgba(255, 255, 255, 0.02)],
    [1, rgba(255, 255, 255, 0.12)],
  ),
  layout: { height: px(30), padding: insets(0, 6, 0, 10) },
  border: {
    width: 0,
    style: 'solid',
    color: rgba(255, 255, 255, 0.4),
    sides: {
      top: { width: 1, color: rgba(255, 255, 255, 0.56) },
      bottom: { width: 1, color: rgba(0, 0, 0, 0.18) },
    },
  },
});
const picked = slot.style({
  material: SEVEN.hover,
  corners: corners(3),
  border: { ...edge, color: rgba(125, 162, 206, 0.85) },
  typography: { color: colorToken('textPrimary') },
});
const item = slot.style({
  corners: corners(3),
  states: {
    hover: {
      material: stops([0, rgba(235, 244, 253, 0.85)], [1, rgba(207, 230, 252, 0.85)]),
      border: { width: 1, style: 'solid', color: rgba(184, 214, 251, 0.8) },
    },
  },
});
const accent = colorToken('accent');
const fill = slot.style({
  material: stops(
    [0, mixColor(accent, top, 0.35)],
    [0.49, accent],
    [0.5, mixColor(accent, black, 0.18)],
    [1, accent],
  ),
  corners: corners(3),
});
const frameSlot = slot.style({
  material: new BackdropMaterial(
    { blurRadius: 16, saturation: 1.5, tintColor: colorToken('canvas'), tintOpacity: 0.42 },
    { fallbackColor: colorToken('surface') },
  ),
  corners: { topLeft: 6, topRight: 6, bottomLeft: 6, bottomRight: 6, shape: 'round' },
  border: { width: 1, color: SEVEN.frameBorder },
  shadows: SEVEN.frameShadows,
});

export const aero = extendTheme(base, {
  id: 'aero',
  name: 'Retro Aero',
  family: 'aero',
  tokens: { desktop: { folder: 'perspective', folderTint: 0xf9bc39, explorer: 'aero' } },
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
    sky: scheme('sky', 'Sky', 0xdcecfb, 0x0b5ea4, 0x101f32, 0x193252, 0x155986),
    lagoon: scheme('lagoon', 'Lagoon', 0xe3f4fc, 0x016390, 0x0c2130, 0x123548, 0x005a87),
    dusk: scheme('dusk', 'Dusk', 0xe8e9fb, 0x3b5192, 0x131624, 0x21273e, 0x394e8d),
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
    ...composeKit({
      field: well,
      panel,
      bar: strip,
      sidebar: strip,
      trough: well,
      knob: gloss,
      item,
      picked,
      fill,
      check: well,
      tab: picked,
      separator: slot.style({ material: new SolidMaterial(colorToken('separator')) }),
    }),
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
      variantSlots: {
        action: {
          close: {
            controls: slot.style({
              layout: { width: px(43), height: px(21) },
              corners: corners(3),
              border: { width: 1, color: rgb(0x913326) },
              typography: { color: rgb(0xffffff) },
              material: stops(
                [0, rgb(0xed9987)],
                [0.48, rgb(0xcf604a)],
                [0.5, rgb(0xa62d19)],
                [1, rgb(0xcd4127)],
              ),
              states: {
                hover: {
                  shadows: [{ offsetX: 0, offsetY: 0, blurRadius: 8, color: rgb(0xff492d) }],
                },
                pressed: { opacity: 0.74 },
              },
            }),
          },
        },
      },
      slots: {
        controls: slot.style({
          layout: { width: px(28), height: px(21) },
          corners: corners(3),
          border: edge,
          material: SEVEN.rest,
          shadows: SEVEN.restShadows,
          states: {
            hover: { material: SEVEN.hover, shadows: SEVEN.focusShadows },
            pressed: { material: SEVEN.pressed },
          },
        }),
        frame: frameSlot,
        titlebar: aeroTitleGlass,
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
          corners: corners(3, 'round'),
        }),
        thumb: slot.style({
          material: SEVEN.rest,
          border: { width: 1, color: colorToken('controlBorderActive') },
          corners: corners(3, 'round'),
        }),
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          hover: {
            thumb: slot.style({
              material: SEVEN.hover,
              border: { width: 1, color: SEVEN.hoverBorder },
              corners: corners(3, 'round'),
              shadows: SEVEN.focusShadows,
            }),
          },
          active: {
            thumb: slot.style({
              material: SEVEN.pressed,
              border: { width: 1, color: SEVEN.pressedBorder },
              corners: corners(3, 'round'),
              shadows: SEVEN.pressedShadows,
            }),
          },
        },
      },
    }),
  },
  variants: {
    vista: {
      defaults: { palette: 'lagoon' },
      materials: { glass: { frame: frameGlass(vistaTint, 0.52, 16, 1.55) } },
      components: defineComponentRecipe(windowContract, {
        slots: {
          frame: slot.style({
            material: new BackdropMaterial(
              {
                blurRadius: 18,
                saturation: 1.55,
                tintColor: colorToken('canvas'),
                tintOpacity: 0.5,
              },
              { fallbackColor: colorToken('surface') },
            ),
            corners: { topLeft: 6, topRight: 6, bottomLeft: 6, bottomRight: 6, shape: 'round' },
            border: { width: 1, color: SEVEN.frameBorder },
            shadows: SEVEN.frameShadows,
          }),
        },
      }),
    },
    dusk: {
      defaults: { palette: 'dusk' },
      materials: { glass: { frame: frameGlass(rgb(0x364974), 0.58, 16, 1.5) } },
      components: defineComponentRecipe(windowContract, {
        slots: {
          frame: slot.style({
            material: new BackdropMaterial(
              {
                blurRadius: 18,
                saturation: 1.5,
                tintColor: colorToken('canvas'),
                tintOpacity: 0.56,
              },
              { fallbackColor: colorToken('surface') },
            ),
            corners: { topLeft: 6, topRight: 6, bottomLeft: 6, bottomRight: 6, shape: 'round' },
            border: { width: 1, color: SEVEN.frameBorder },
            shadows: SEVEN.frameShadows,
          }),
        },
      }),
    },
    seven: { materials: { glass: { frame: frameGlass(sevenTint, 0.34, 14, 1.5) } } },
  },
});

export const aeroVista = defineThemePreset({
  id: 'aero-vista',
  name: 'Lagoon',
  theme: aero,
  selection: { variant: 'vista' },
});
export const aeroSeven = defineThemePreset({
  id: 'aero-seven',
  name: 'Sky',
  theme: aero,
  selection: { variant: 'seven' },
});
/** Aero Dark is a preset — a selection over the same theme — not a separate theme. */
export const aeroDark = defineThemePreset({
  id: 'aero-dark',
  name: 'Dusk',
  theme: aero,
  selection: { variant: 'dusk', appearance: 'dark' },
});
