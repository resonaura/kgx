/* SPDX-License-Identifier: Apache-2.0. */
/*
 * Acryl: Windows 10 Fluent Design System (UWP, 2017–2021) — Acrylic translucency with high blur
 * and tint fallback, sharp 0px structural corners, Reveal-style crisp hover border highlights,
 * left-bar NavigationView selection, and bold 2px-bordered inputs and toggle switches.
 * Data only; no Microsoft fonts, icons, or bitmaps are bundled.
 */

import {
  buttonContract,
  cardContract,
  dialogContract,
  inputContract,
  progressContract,
  scrollbarContract,
  segmentedContract,
  switchContract,
  tabsContract,
  windowContract,
} from '@kgx/contracts';
import {
  BackdropMaterial,
  SolidMaterial,
  colorToken,
  corners,
  insets,
  px,
  rgba,
  transparentColor,
} from '@kgx/ir';
import {
  defineComponentRecipe,
  extendTheme,
  slot,
  type MaterialContext,
  type PaletteSpec,
} from '@kgx/theme';
import { base, composeKit, rgb, surfaceScale } from '@kgx/theme-base';
import { acrylButtonRecipe } from './button.js';

const square = corners(0, 'round');
const pill = corners(999, 'round');

const acrylicMaterial =
  (blurRadius: number, saturation: number, lightOpacity: number, darkOpacity: number) =>
  ({ reducedTransparency, appearance }: MaterialContext) => {
    const baseColor = appearance === 'dark' ? rgb(0x1f1f1f) : rgb(0xf2f2f2);
    return reducedTransparency
      ? new SolidMaterial(baseColor)
      : new BackdropMaterial(
          {
            blurRadius,
            saturation,
            tintColor: baseColor,
            tintOpacity: appearance === 'dark' ? darkOpacity : lightOpacity,
          },
          { fallbackColor: baseColor },
        );
  };

function acrylPalette(
  id: string,
  name: string,
  accentLight: number,
  hoverLight: number,
  accentDark: number,
  hoverDark: number,
  hue: number,
): PaletteSpec {
  return {
    id,
    name,
    neutral: { hue: 0, chroma: 0 },
    accent: { mode: 'chromatic', hue, chroma: 0.16 },
    overrides: {
      light: {
        ...surfaceScale({
          canvas: 0xe6e6e6,
          surface: 0xf2f2f2,
          inset: 0xe6e6e6,
          ink: 0x000000,
          muted: 0x5c5c5c,
          outline: 0x6b6b6b,
          accent: accentLight,
          hover: hoverLight,
        }),
        card: rgb(0xffffff),
        surfaceElevated: rgb(0xfafafa),
        surfaceHover: rgb(0xe5e5e5),
        surfaceActive: rgb(0xd4d4d4),
        controlFill: rgb(0xe1e1e1),
        border: rgb(0x9a9a9a),
        borderSubtle: rgb(0xd1d1d1),
        controlBorderActive: rgb(0x666666),
        focusRing: rgb(0x000000),
        separator: rgba(0, 0, 0, 0.14),
        selectionHighlight: rgba(
          accentLight >> 16,
          (accentLight >> 8) & 255,
          accentLight & 255,
          0.2,
        ),
      },
      dark: {
        ...surfaceScale({
          canvas: 0x171717,
          surface: 0x1f1f1f,
          inset: 0x2b2b2b,
          ink: 0xffffff,
          muted: 0xb3b3b3,
          outline: 0x767676,
          accent: accentDark,
          hover: hoverDark,
        }),
        card: rgb(0x262626),
        surfaceElevated: rgb(0x2b2b2b),
        surfaceHover: rgb(0x3a3a3a),
        surfaceActive: rgb(0x474747),
        controlFill: rgb(0x333333),
        border: rgb(0x666666),
        borderSubtle: rgb(0x3d3d3d),
        controlBorderActive: rgb(0x858585),
        focusRing: rgb(0xffffff),
        separator: rgba(255, 255, 255, 0.14),
        selectionHighlight: rgba(accentDark >> 16, (accentDark >> 8) & 255, accentDark & 255, 0.34),
      },
    },
  };
}

const well = slot.style({
  corners: square,
  material: new SolidMaterial(colorToken('card')),
  border: { width: 2, style: 'solid', color: colorToken('controlBorderActive') },
  states: {
    hover: { border: { width: 2, style: 'solid', color: colorToken('textPrimary') } },
    focus: { border: { width: 2, style: 'solid', color: colorToken('accent') } },
  },
});
const panel = slot.style({
  corners: square,
  material: new SolidMaterial(colorToken('surfaceElevated')),
  border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
  shadows: [{ offsetX: 0, offsetY: 8, blurRadius: 16, color: rgba(0, 0, 0, 0.18) }],
});
const navItem = slot.style({
  corners: square,
  states: {
    hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
    pressed: { material: new SolidMaterial(colorToken('surfaceActive')) },
  },
});
const navPicked = slot.style({
  corners: square,
  material: new SolidMaterial(colorToken('selectionHighlight')),
  border: {
    width: 0,
    style: 'solid',
    color: colorToken('accent'),
    sides: { left: { width: 3, color: colorToken('accent') } },
  },
  typography: { color: colorToken('textPrimary'), weight: 600 },
});
const pivot = slot.style({
  corners: square,
  material: new SolidMaterial(transparentColor),
  border: {
    width: 0,
    style: 'solid',
    color: colorToken('accent'),
    sides: { bottom: { width: 2, color: colorToken('accent') } },
  },
});

export const acryl = extendTheme(base, {
  id: 'acryl',
  name: 'Acryl',
  family: 'acryl',
  tokens: { desktop: { folder: 'tile', folderTint: -1, explorer: 'acryl' } },
  geometry: {
    radii: { control: 0, field: 0, inset: 0, card: 0, panel: 0, pill: 999 },
    blur: { sm: 12, md: 22, lg: 30, glass: 26 },
    fontFamilies: {
      sans: '"Segoe UI", "Selawik", system-ui, sans-serif',
      mono: 'Consolas, "Cascadia Mono", ui-monospace, monospace',
      display: '"Segoe UI Light", "Segoe UI", "Selawik", system-ui, sans-serif',
    },
  },
  palettes: {
    blue: acrylPalette('blue', 'Blue', 0x0078d7, 0x106ebe, 0x0078d4, 0x2b88d8, 252),
    teal: acrylPalette('teal', 'Teal', 0x008299, 0x006b7d, 0x0099bc, 0x1db0d4, 212),
    violet: acrylPalette('violet', 'Iris', 0x744da9, 0x5c3c8a, 0x8e6bc0, 0xa283d0, 294),
    crimson: acrylPalette('crimson', 'Crimson', 0xd13438, 0xb0282c, 0xe74856, 0xee6a76, 22),
  },
  materials: {
    acrylic: {
      frame: acrylicMaterial(28, 1.4, 0.74, 0.72),
      overlay: acrylicMaterial(22, 1.35, 0.8, 0.78),
      surface: new SolidMaterial(colorToken('surface')),
      card: new SolidMaterial(colorToken('card')),
      control: new SolidMaterial(colorToken('controlFill')),
    },
  },
  overlays: { dim: { scrim: { tint: [0, 0, 0], alpha: 0.4 } } },
  motion: {
    // Fluent 1 fast-out, long-settle curve.
    enter: {
      initial: { opacity: 0, y: 12 },
      animate: { opacity: 1, y: 0 },
      durationMs: 167,
      ease: [0.1, 0.9, 0.2, 1],
    },
  },
  defaults: {
    palette: 'blue',
    appearance: 'light',
    material: 'acrylic',
    overlay: 'dim',
  },
  components: {
    ...composeKit({
      field: well,
      panel,
      bar: slot.style({
        corners: square,
        material: new SolidMaterial(colorToken('surfaceSecondary')),
        border: {
          width: 0,
          style: 'solid',
          color: colorToken('borderSubtle'),
          sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
        },
      }),
      sidebar: slot.style({
        corners: square,
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.82)),
        border: {
          width: 0,
          style: 'solid',
          color: colorToken('borderSubtle'),
          sides: { right: { width: 1, color: colorToken('borderSubtle') } },
        },
      }),
      trough: slot.style({
        corners: square,
        material: new SolidMaterial(colorToken('controlFill')),
      }),
      fill: slot.style({ corners: square, material: new SolidMaterial(colorToken('accent')) }),
      knob: slot.style({ corners: pill, material: new SolidMaterial(colorToken('accent')) }),
      switchTrack: slot.style({
        corners: pill,
        material: new SolidMaterial(transparentColor),
        border: { width: 2, style: 'solid', color: colorToken('textPrimary') },
      }),
      switchOn: slot.style({
        corners: pill,
        material: new SolidMaterial(colorToken('accent')),
        border: { width: 2, style: 'solid', color: colorToken('accent') },
      }),
      switchThumb: slot.style({
        corners: pill,
        material: new SolidMaterial(colorToken('textPrimary')),
      }),
      indicator: pivot,
      tab: pivot,
      item: navItem,
      picked: navPicked,
      separator: slot.style({ material: new SolidMaterial(colorToken('separator')) }),
      check: well,
      checked: slot.style({
        corners: square,
        material: new SolidMaterial(colorToken('accent')),
        border: { width: 2, style: 'solid', color: colorToken('accent') },
        typography: { color: colorToken('accentForeground') },
      }),
    }),
    ...defineComponentRecipe(segmentedContract, {
      slots: {
        track: slot.style({
          corners: square,
          material: new SolidMaterial(colorToken('controlFill')),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        }),
        indicator: slot.style({
          corners: square,
          material: new SolidMaterial(colorToken('card')),
          border: { width: 1, style: 'solid', color: colorToken('accent') },
          shadows: [],
        }),
        segment: navItem,
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(tabsContract, {
      slots: {
        track: slot.style({ corners: square, material: new SolidMaterial(transparentColor) }),
        indicator: pivot,
        segment: navItem,
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(buttonContract, {
      recipe: acrylButtonRecipe,
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({
          corners: square,
          material: new SolidMaterial(colorToken('card')),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(inputContract, {
      slots: { field: well, decoration: slot.disabled },
    }),
    ...defineComponentRecipe(dialogContract, {
      slots: {
        surface: slot.style({
          corners: square,
          material: new SolidMaterial(colorToken('surfaceElevated')),
          border: { width: 1, style: 'solid', color: colorToken('accent') },
          shadows: [{ offsetX: 0, offsetY: 16, blurRadius: 32, color: rgba(0, 0, 0, 0.28) }],
        }),
        title: slot.style({ typography: { size: 20, weight: 600 } }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(progressContract, {
      slots: {
        track: slot.style({
          corners: square,
          layout: { height: px(4) },
          material: new SolidMaterial(colorToken('controlFill')),
        }),
        fill: slot.style({
          corners: square,
          material: new SolidMaterial(colorToken('accent')),
        }),
      },
    }),
    ...defineComponentRecipe(switchContract, {
      slots: {
        track: slot.style({
          corners: pill,
          material: new SolidMaterial(transparentColor),
          border: { width: 2, style: 'solid', color: colorToken('textPrimary') },
        }),
        thumb: slot.style({
          corners: pill,
          material: new SolidMaterial(colorToken('textPrimary')),
        }),
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          on: {
            track: slot.style({
              corners: pill,
              material: new SolidMaterial(colorToken('accent')),
              border: { width: 2, style: 'solid', color: colorToken('accent') },
            }),
            thumb: slot.style({
              corners: pill,
              material: new SolidMaterial(colorToken('accentForeground')),
            }),
          },
        },
      },
    }),
    ...defineComponentRecipe(windowContract, {
      variantSlots: {
        action: {
          close: {
            controls: slot.style({
              layout: { width: px(44), height: px(32) },
              corners: square,
              material: new SolidMaterial(transparentColor),
              typography: { color: colorToken('textPrimary') },
              states: {
                hover: {
                  material: new SolidMaterial(rgba(232, 17, 35)),
                  textColor: rgba(255, 255, 255),
                },
                pressed: {
                  material: new SolidMaterial(rgba(232, 17, 35, 0.8)),
                  textColor: rgba(255, 255, 255),
                },
              },
            }),
          },
        },
      },
      slots: {
        frame: slot.style({
          corners: square,
          material: new BackdropMaterial(
            {
              blurRadius: 28,
              saturation: 1.4,
              tintColor: colorToken('surface'),
              tintOpacity: 0.82,
            },
            { fallbackColor: colorToken('surface') },
          ),
          border: { width: 1, style: 'solid', color: colorToken('accent') },
          shadows: [{ offsetX: 0, offsetY: 12, blurRadius: 28, color: rgba(0, 0, 0, 0.24) }],
        }),
        titlebar: slot.style({
          material: new SolidMaterial(transparentColor),
          layout: { height: px(32), padding: insets(0, 0, 0, 12) },
        }),
        caption: slot.style({
          typography: { size: 12, weight: 400, color: colorToken('textPrimary') },
        }),
        controls: slot.style({
          layout: { width: px(44), height: px(32) },
          corners: square,
          material: new SolidMaterial(transparentColor),
          typography: { color: colorToken('textPrimary') },
          states: {
            hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
            pressed: { material: new SolidMaterial(colorToken('surfaceActive')) },
          },
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(scrollbarContract, {
      slots: {
        track: slot.style({ corners: square, material: new SolidMaterial(transparentColor) }),
        thumb: slot.style({
          corners: square,
          material: new SolidMaterial(colorToken('textMuted', 0.45)),
        }),
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          hover: {
            thumb: slot.style({
              corners: square,
              material: new SolidMaterial(colorToken('textMuted', 0.72)),
            }),
          },
          active: {
            thumb: slot.style({
              corners: square,
              material: new SolidMaterial(colorToken('textSecondary', 0.85)),
            }),
          },
        },
      },
    }),
  },
});
