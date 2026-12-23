/* SPDX-License-Identifier: Apache-2.0. */
/*
 * Fluent: Windows 11 Fluent 2 / WinUI 3 (2021+) — Mica calm window base and Acrylic flyouts,
 * official ControlCornerRadius (4px) and OverlayCornerRadius (8px), Segoe UI Variable ramp,
 * directional ControlElevationBorderBrush strokes, bottom-accented TextBox focus line,
 * NavigationView left accent pill indicator, and Win11 light (#005fb8) / dark (#60cdff) accents.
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
import { fluentButtonRecipe } from './button.js';

const controlRadius = corners(4, 'round');
const overlayRadius = corners(8, 'round');
const pill = corners(999, 'round');

const micaMaterial =
  (alt: boolean) =>
  ({ reducedTransparency, appearance }: MaterialContext) => {
    const tint =
      appearance === 'dark' ? rgb(alt ? 0x1c1c1c : 0x202020) : rgb(alt ? 0xebeef2 : 0xf3f3f3);
    return reducedTransparency
      ? new SolidMaterial(tint)
      : new BackdropMaterial(
          {
            blurRadius: 30,
            saturation: 1.25,
            tintColor: tint,
            tintOpacity: appearance === 'dark' ? 0.8 : 0.86,
          },
          { fallbackColor: tint },
        );
  };

const acrylicFlyout = ({ reducedTransparency, appearance }: MaterialContext) => {
  const tint = appearance === 'dark' ? rgb(0x2c2c2c) : rgb(0xfcfcfc);
  return reducedTransparency
    ? new SolidMaterial(tint)
    : new BackdropMaterial(
        {
          blurRadius: 24,
          saturation: 1.35,
          tintColor: tint,
          tintOpacity: appearance === 'dark' ? 0.78 : 0.82,
        },
        { fallbackColor: tint },
      );
};

function fluentPalette(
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
    neutral: { hue: 240, chroma: 0.004 },
    accent: { mode: 'chromatic', hue, chroma: 0.16 },
    overrides: {
      light: {
        ...surfaceScale({
          canvas: 0xf3f3f3,
          surface: 0xf3f3f3,
          inset: 0xf9f9f9,
          ink: 0x1a1a1a,
          muted: 0x5c5c5c,
          outline: 0xc9c9c9,
          accent: accentLight,
          onAccent: 0xffffff,
          hover: hoverLight,
        }),
        card: rgb(0xffffff),
        surfaceElevated: rgb(0xfcfcfc),
        surfaceSecondary: rgb(0xeaeef2),
        surfaceHover: rgba(0, 0, 0, 0.045),
        surfaceActive: rgba(0, 0, 0, 0.08),
        controlFill: rgba(255, 255, 255, 0.72),
        border: rgb(0xc8c8c8),
        borderSubtle: rgb(0xe5e5e5),
        controlBorderActive: rgb(0x868686),
        focusRing: rgb(0x1a1a1a),
        separator: rgba(0, 0, 0, 0.08),
        selectionHighlight: rgba(0, 0, 0, 0.055),
      },
      dark: {
        ...surfaceScale({
          canvas: 0x202020,
          surface: 0x202020,
          inset: 0x2b2b2b,
          ink: 0xffffff,
          muted: 0xc4c4c4,
          outline: 0x555555,
          accent: accentDark,
          onAccent: 0x000000,
          hover: hoverDark,
        }),
        card: rgb(0x2b2b2b),
        surfaceElevated: rgb(0x2c2c2c),
        surfaceSecondary: rgb(0x1c1c1c),
        surfaceHover: rgba(255, 255, 255, 0.065),
        surfaceActive: rgba(255, 255, 255, 0.04),
        controlFill: rgba(255, 255, 255, 0.06),
        border: rgb(0x3f3f3f),
        borderSubtle: rgb(0x333333),
        controlBorderActive: rgb(0x9a9a9a),
        focusRing: rgb(0xffffff),
        separator: rgba(255, 255, 255, 0.09),
        selectionHighlight: rgba(255, 255, 255, 0.075),
      },
    },
  };
}

// WinUI 3 TextBox signature bottom-accented border.
const inputField = slot.style({
  corners: controlRadius,
  material: new SolidMaterial(colorToken('card')),
  border: {
    width: 1,
    style: 'solid',
    color: colorToken('borderSubtle'),
    sides: { bottom: { width: 1, color: colorToken('controlBorderActive') } },
  },
  states: {
    hover: { material: new SolidMaterial(colorToken('surfaceElevated')) },
    focus: {
      border: {
        width: 1,
        style: 'solid',
        color: colorToken('borderSubtle'),
        sides: { bottom: { width: 2, color: colorToken('accent') } },
      },
    },
  },
});

const flyoutPanel = slot.style({
  corners: overlayRadius,
  material: new SolidMaterial(colorToken('surfaceElevated')),
  border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
  shadows: [
    { offsetX: 0, offsetY: 2, blurRadius: 4, color: rgba(0, 0, 0, 0.08) },
    { offsetX: 0, offsetY: 8, blurRadius: 20, color: rgba(0, 0, 0, 0.16) },
  ],
});

const navItem = slot.style({
  corners: controlRadius,
  states: {
    hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
    pressed: { material: new SolidMaterial(colorToken('surfaceActive')) },
  },
});

const navPicked = slot.style({
  corners: controlRadius,
  material: new SolidMaterial(colorToken('selectionHighlight')),
  typography: { color: colorToken('textPrimary'), weight: 600 },
});

const activeTab = slot.style({
  corners: controlRadius,
  material: new SolidMaterial(colorToken('card')),
  border: {
    width: 0,
    style: 'solid',
    color: colorToken('accent'),
    sides: { bottom: { width: 2, color: colorToken('accent') } },
  },
});

export const fluent = extendTheme(base, {
  id: 'fluent',
  name: 'Fluent',
  family: 'fluent',
  tokens: { desktop: { folder: 'soft', folderTint: 0xffc83d, explorer: 'fluent' } },
  geometry: {
    radii: { control: 4, field: 4, inset: 4, card: 8, panel: 8, pill: 999 },
    blur: { sm: 12, md: 24, lg: 32, glass: 30 },
    fontFamilies: {
      sans: '"Segoe UI Variable Text", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
      mono: '"Cascadia Mono", Consolas, ui-monospace, monospace',
      display:
        '"Segoe UI Variable Display", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif',
    },
  },
  palettes: {
    blue: fluentPalette('blue', 'Windows Blue', 0x005fb8, 0x196ebf, 0x60cdff, 0x76d4ff, 255),
    lavender: fluentPalette('lavender', 'Lavender', 0x5a52c7, 0x6a63cf, 0xa39cff, 0xb3adff, 286),
    teal: fluentPalette('teal', 'Lagoon', 0x0f7b78, 0x1b8b88, 0x5ad4d0, 0x72ddd9, 192),
    coral: fluentPalette('coral', 'Sunset', 0xb84435, 0xc35446, 0xff9b8f, 0xffafa6, 26),
  },
  materials: {
    mica: {
      frame: micaMaterial(false),
      sidebar: micaMaterial(true),
      overlay: acrylicFlyout,
      surface: new SolidMaterial(colorToken('surface')),
      card: new SolidMaterial(colorToken('card')),
      control: new SolidMaterial(colorToken('controlFill')),
    },
  },
  overlays: { dim: { scrim: { tint: [0, 0, 0], alpha: 0.3 } } },
  motion: {
    // WinUI 3 ControlFastOutSlowIn entrance.
    enter: {
      initial: { opacity: 0, y: 10 },
      animate: { opacity: 1, y: 0 },
      durationMs: 250,
      ease: [0, 0, 0, 1],
    },
  },
  defaults: {
    palette: 'blue',
    appearance: 'light',
    material: 'mica',
    overlay: 'dim',
  },
  components: {
    ...composeKit({
      field: inputField,
      panel: flyoutPanel,
      bar: slot.style({
        corners: overlayRadius,
        material: new SolidMaterial(colorToken('card')),
        border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      }),
      sidebar: slot.style({
        corners: corners(0),
        material: new SolidMaterial(colorToken('surfaceSecondary', 0.85)),
      }),
      trough: slot.style({
        corners: pill,
        material: new SolidMaterial(colorToken('border')),
      }),
      fill: slot.style({ corners: pill, material: new SolidMaterial(colorToken('accent')) }),
      knob: slot.style({
        corners: pill,
        material: new SolidMaterial(colorToken('card')),
        border: { width: 1, style: 'solid', color: colorToken('border') },
        shadows: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: rgba(0, 0, 0, 0.2) }],
      }),
      switchTrack: slot.style({
        corners: pill,
        material: new SolidMaterial(transparentColor),
        border: { width: 1, style: 'solid', color: colorToken('controlBorderActive') },
      }),
      switchOn: slot.style({
        corners: pill,
        material: new SolidMaterial(colorToken('accent')),
        border: { width: 1, style: 'solid', color: colorToken('accent') },
      }),
      switchThumb: slot.style({
        corners: pill,
        material: new SolidMaterial(colorToken('textSecondary')),
      }),
      indicator: activeTab,
      tab: activeTab,
      item: navItem,
      picked: navPicked,
      separator: slot.style({ material: new SolidMaterial(colorToken('separator')) }),
      check: slot.style({
        corners: controlRadius,
        material: new SolidMaterial(transparentColor),
        border: { width: 1, style: 'solid', color: colorToken('controlBorderActive') },
      }),
      checked: slot.style({
        corners: controlRadius,
        material: new SolidMaterial(colorToken('accent')),
        border: { width: 1, style: 'solid', color: colorToken('accent') },
        typography: { color: colorToken('accentForeground') },
      }),
    }),
    ...defineComponentRecipe(segmentedContract, {
      slots: {
        track: slot.style({
          corners: controlRadius,
          material: new SolidMaterial(colorToken('selectionHighlight')),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        }),
        indicator: slot.style({
          corners: controlRadius,
          material: new SolidMaterial(colorToken('card')),
          border: {
            width: 1,
            style: 'solid',
            color: colorToken('borderSubtle'),
            sides: { bottom: { width: 1, color: colorToken('border') } },
          },
          shadows: [{ offsetX: 0, offsetY: 1, blurRadius: 2, color: rgba(0, 0, 0, 0.08) }],
        }),
        segment: navItem,
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(tabsContract, {
      slots: {
        track: slot.style({
          corners: controlRadius,
          material: new SolidMaterial(transparentColor),
        }),
        indicator: activeTab,
        segment: navItem,
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(buttonContract, {
      recipe: fluentButtonRecipe,
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({
          corners: overlayRadius,
          material: new SolidMaterial(colorToken('card')),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          shadows: [{ offsetX: 0, offsetY: 1, blurRadius: 2, color: rgba(0, 0, 0, 0.04) }],
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(inputContract, {
      slots: { field: inputField, decoration: slot.disabled },
    }),
    ...defineComponentRecipe(dialogContract, {
      slots: {
        surface: slot.style({
          corners: overlayRadius,
          material: new SolidMaterial(colorToken('surfaceElevated')),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          shadows: [{ offsetX: 0, offsetY: 20, blurRadius: 48, color: rgba(0, 0, 0, 0.28) }],
        }),
        title: slot.style({ typography: { size: 20, weight: 600 } }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(progressContract, {
      slots: {
        track: slot.style({
          corners: pill,
          layout: { height: px(3) },
          material: new SolidMaterial(colorToken('controlBorderActive', 0.4)),
        }),
        fill: slot.style({
          corners: pill,
          material: new SolidMaterial(colorToken('accent')),
        }),
      },
    }),
    ...defineComponentRecipe(switchContract, {
      slots: {
        track: slot.style({
          corners: pill,
          material: new SolidMaterial(transparentColor),
          border: { width: 1, style: 'solid', color: colorToken('controlBorderActive') },
        }),
        thumb: slot.style({
          corners: pill,
          material: new SolidMaterial(colorToken('textSecondary')),
        }),
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          on: {
            track: slot.style({
              corners: pill,
              material: new SolidMaterial(colorToken('accent')),
              border: { width: 1, style: 'solid', color: colorToken('accent') },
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
              layout: { width: px(46), height: px(32) },
              corners: corners(0),
              material: new SolidMaterial(transparentColor),
              typography: { color: colorToken('textPrimary') },
              states: {
                hover: {
                  material: new SolidMaterial(rgba(196, 43, 28)),
                  textColor: rgba(255, 255, 255),
                },
                pressed: {
                  material: new SolidMaterial(rgba(196, 43, 28, 0.85)),
                  textColor: rgba(255, 255, 255),
                },
              },
            }),
          },
        },
      },
      slots: {
        frame: slot.style({
          corners: overlayRadius,
          material: new BackdropMaterial(
            {
              blurRadius: 30,
              saturation: 1.25,
              tintColor: colorToken('surface'),
              tintOpacity: 0.86,
            },
            { fallbackColor: colorToken('surface') },
          ),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          shadows: [{ offsetX: 0, offsetY: 16, blurRadius: 40, color: rgba(0, 0, 0, 0.24) }],
        }),
        titlebar: slot.style({
          material: new SolidMaterial(transparentColor),
          layout: { height: px(32), padding: insets(0, 0, 0, 12) },
        }),
        caption: slot.style({
          typography: { size: 12, weight: 400, color: colorToken('textPrimary') },
        }),
        controls: slot.style({
          layout: { width: px(46), height: px(32) },
          corners: corners(0),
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
        track: slot.style({ corners: pill, material: new SolidMaterial(transparentColor) }),
        thumb: slot.style({
          corners: pill,
          material: new SolidMaterial(colorToken('textMuted', 0.45)),
        }),
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          hover: {
            thumb: slot.style({
              corners: pill,
              material: new SolidMaterial(colorToken('textMuted', 0.72)),
            }),
          },
          active: {
            thumb: slot.style({
              corners: pill,
              material: new SolidMaterial(colorToken('textSecondary', 0.85)),
            }),
          },
        },
      },
    }),
  },
});
