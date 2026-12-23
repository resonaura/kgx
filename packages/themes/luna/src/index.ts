/*
 * Luna: a 2001-era desktop family with Blue, Olive, and Silver color schemes — rounded window
 * caps, glossy vertical gradients, and soft-cornered buttons — expressed purely as gradients,
 * borders, and corner radii. No Microsoft bitmaps, glyphs, or fonts are bundled.
 */

import {
  buttonContract,
  cardContract,
  dialogContract,
  checkboxContract,
  inputContract,
  progressContract,
  scrollbarContract,
  tabsContract,
  windowContract,
} from '@kgx/contracts';
import {
  GradientMaterial,
  SolidMaterial,
  corners,
  colorToken,
  insets,
  px,
  rgba,
  type ColorValue,
  type GradientStop,
} from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import {
  defineComponentRecipe,
  defineThemePreset,
  extendTheme,
  slot,
  type PaletteSpec,
  type ThemeLayer,
} from '@kgx/theme';
import { base, composeKit, surfaceScale, rgb } from '@kgx/theme-base';
import { XP, xpSlots } from './xp.js';

export { XP } from './xp.js';

const vertical = (...stops: readonly ColorValue[]): GradientMaterial =>
  new GradientMaterial(
    stops.map((color, i): GradientStop => ({ offset: i / (stops.length - 1), color })),
    180,
  );

const white = colorToken('surfaceElevated');

export const lunaButtonRecipe = defineRecipe({
  base: {
    layout: {
      height: px(23),
      padding: insets(0, 12),
      alignItems: 'center',
      justifyContent: 'center',
    },
    material: XP.buttonFace,
    border: { width: 1, style: 'solid', color: XP.buttonBorder },
    corners: corners(3, 'round'),
    typography: { fontFamily: 'sans', size: 11 },
    cursor: 'default',
    selectNone: true,
    transitionMs: 80,
    states: {
      hover: { shadows: XP.buttonHover },
      pressed: { material: XP.buttonPressed },
      focus: { shadows: XP.buttonFocus },
      disabled: {
        textColor: rgba(161, 161, 146),
        border: { width: 1, color: rgba(201, 199, 186) },
      },
    },
  },
});

interface Scheme {
  readonly id: string;
  readonly name: string;
  readonly hue: number;
  readonly chroma: number;
  /** Caption gradient, top to bottom; Blue takes XP.css's caption and frame instead. */
  readonly caption?: readonly ColorValue[];
  readonly face: ColorValue;
}

const SCHEMES: readonly Scheme[] = [
  {
    id: 'blue',
    name: 'Blue',
    hue: 262,
    chroma: 0.17,
    face: rgba(236, 233, 216),
  },
  {
    id: 'olive',
    name: 'Olive Green',
    hue: 125,
    chroma: 0.09,
    caption: [rgba(139, 161, 105), rgba(192, 206, 150), rgba(146, 163, 106), rgba(117, 137, 81)],
    face: rgb(0xe7e6d0),
  },
  {
    id: 'silver',
    name: 'Silver',
    hue: 250,
    chroma: 0.02,
    caption: [rgba(192, 192, 207), rgba(248, 248, 250), rgba(200, 200, 212), rgba(166, 166, 184)],
    face: rgba(224, 223, 227),
  },
];

function paletteOf(s: Scheme): PaletteSpec {
  const olive = s.id === 'olive',
    silver = s.id === 'silver';
  const edge = olive ? 0x667142 : silver ? 0x666a87 : 0x4565a0;
  const accent = olive ? 0x556c25 : silver ? 0x505b87 : 0x2156bf;
  const cap = olive ? 0x51692d : silver ? 0x515886 : 0x2355b4;
  const face = olive ? 0x323921 : silver ? 0x323243 : 0x223153;
  return {
    id: s.id,
    name: s.name,
    neutral: { hue: silver ? 260 : olive ? 111 : 85, chroma: 0.012 },
    accent: { mode: 'chromatic', hue: s.hue, chroma: s.chroma },
    overrides: {
      light: {
        ...surfaceScale({
          canvas: olive ? 0xe7e6d0 : silver ? 0xe0dfe8 : 0xece9d8,
          surface: 0xffffff,
          inset: olive ? 0xf4f4e6 : silver ? 0xf0eff6 : 0xf7f6ec,
          ink: 0x141624,
          muted: 0x53566a,
          outline: edge,
          accent,
        }),
        surface: s.face,
        card: s.face,
        controlFill: s.face,
        materialTop: rgb(0xffffff),
        materialBottom: rgb(olive ? 0xc9cbb3 : silver ? 0xc6c5d3 : 0xd8d0c4),
        controlFillHover: rgb(olive ? 0xe6ebd4 : silver ? 0xe9e9f0 : 0xecebe5),
        controlFillActive: rgb(olive ? 0xc1c7a3 : silver ? 0xbfc3d8 : 0xc6d6fd),
        controlBorderActive: rgb(olive ? 0x58622f : silver ? 0x595976 : 0x003c74),
      },
      dark: {
        ...surfaceScale({
          canvas: olive ? 0x25291d : silver ? 0x20202b : 0x172133,
          surface: face,
          inset: olive ? 0x151910 : silver ? 0x14141e : 0x101725,
          ink: 0xf5f7ff,
          muted: 0xc5cce0,
          outline: olive ? 0xa8b97c : silver ? 0xa6a7cc : 0x8db1ee,
          accent: cap,
        }),
        controlFill: rgb(face),
        materialTop: rgb(olive ? 0x58633a : silver ? 0x565672 : 0x435d89),
        materialBottom: rgb(olive ? 0x151e0d : silver ? 0x11101f : 0x091833),
        controlFillHover: rgb(face),
        controlFillActive: rgb(cap),
        surfaceElevated: rgb(olive ? 0x202716 : silver ? 0x262631 : 0x192643),
      },
    },
  };
}

const edge = { width: 1, style: 'solid' as const, color: colorToken('controlBorderActive') };
const field = slot.style({
  material: new SolidMaterial(white),
  border: edge,
  corners: corners(0),
  states: { focus: { border: { ...edge, color: colorToken('focusRing') } } },
});
const panel = slot.style({
  material: new SolidMaterial(colorToken('surface')),
  border: edge,
  corners: corners(3),
  shadows: [{ offsetX: 2, offsetY: 3, blurRadius: 4, color: rgba(0, 0, 0, 0.24) }],
});
const knob = slot.style({
  material: XP.buttonFace,
  corners: corners(3),
  border: edge,
  states: { hover: { shadows: XP.buttonHover }, pressed: { material: XP.buttonPressed } },
});
const picked = slot.style({
  material: new SolidMaterial(colorToken('accent')),
  corners: corners(2),
  typography: { color: colorToken('accentForeground') },
});
const bar = slot.style({
  material: vertical(
    colorToken('materialTop'),
    colorToken('controlFillHover'),
    colorToken('materialBottom'),
  ),
  corners: corners(3),
  border: { ...edge, color: colorToken('borderSubtle') },
});
const item = slot.style({
  corners: corners(2),
  states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
});

/** A scheme variant re-skins the caption and picks its palette by default. Blue is measured
 *  from XP.css; Olive Green and Silver share its caption geometry with their own gradients. */
const captionButton = (colors: readonly ColorValue[]) =>
  slot.style({
    layout: { width: px(21), height: px(21) },
    corners: corners(4),
    material: vertical(...colors),
    typography: { color: rgb(0xffffff) },
    border: { width: 1, color: rgb(0xffffff) },
    shadows: [{ offsetX: -1, offsetY: -1, blurRadius: 2, color: rgba(0, 0, 0, 0.32), inset: true }],
    states: { hover: { opacity: 0.84 }, pressed: { opacity: 0.68 } },
  });
const schemeLayer = (s: Scheme): ThemeLayer => {
  const olive = s.id === 'olive';
  const silver = s.id === 'silver';
  return {
    defaults: { palette: s.id },
    tokens: {
      desktop: {
        folder: 'tabbed',
        folderTint: 0xffbe3b,
        explorer: 'luna',
        taskPaneTop: olive ? 0xc2d19f : silver ? 0xc6c8d8 : 0x7ba2e7,
        taskPaneBottom: olive ? 0x99ae76 : silver ? 0x9fa3b8 : 0x6375d6,
        taskCardBody: olive ? 0xf2f4e6 : silver ? 0xf0eff6 : 0xd6dff7,
        taskCardHeader: olive ? 0xe5eccd : silver ? 0xe6e7f0 : 0xffffff,
        taskCardInk: olive ? 0x3b4e1e : silver ? 0x393c54 : 0x215dc6,
      },
    },
    components: defineComponentRecipe(windowContract, {
      variantSlots: {
        action: {
          close: {
            controls: captionButton([rgb(0xffb398), rgb(0xe95528), rgb(0xc83512)]),
          },
        },
      },
      slots: {
        controls: captionButton([rgb(0xaacbff), colorToken('accent'), colorToken('accentHover')]),
        ...(s.caption
          ? {
              frame: slot.style({
                material: new SolidMaterial(colorToken('surface')),
                border: { width: 3, color: colorToken('accent') },
                corners: corners(7),
              }),
              titlebar: xpSlots.titlebarWith(vertical(...s.caption)),
              caption: slot.style({ typography: { color: rgb(0x141624), weight: 700 } }),
            }
          : {
              frame: xpSlots.frame,
              titlebar: xpSlots.titlebar,
              caption: slot.style({ typography: { color: rgb(0xffffff), weight: 700 } }),
            }),
      },
    }),
  };
};

const variants = Object.fromEntries(SCHEMES.map((s) => [s.id, schemeLayer(s)]));

export const luna = extendTheme(base, {
  id: 'luna',
  name: 'Retro Meadow',
  family: 'luna',
  tokens: {
    desktop: {
      folder: 'tabbed',
      folderTint: 0xffbe3b,
      explorer: 'luna',
      taskPaneTop: 0x7ba2e7,
      taskPaneBottom: 0x6375d6,
      taskCardBody: 0xd6dff7,
      taskCardHeader: 0xffffff,
      taskCardInk: 0x215dc6,
    },
  },
  geometry: {
    radii: { control: 3, field: 0, inset: 0, card: 4, panel: 8, pill: 999 },
    blur: { sm: 0, md: 0, lg: 0, glass: 0 },
    fontFamilies: {
      sans: 'Tahoma, "Segoe UI", Verdana, sans-serif',
      mono: '"Lucida Console", "Courier New", monospace',
      display: '"Trebuchet MS", Tahoma, sans-serif',
    },
  },
  palettes: Object.fromEntries(SCHEMES.map((s) => [s.id, paletteOf(s)])),
  variants,
  materials: {
    solid: {
      control: XP.buttonFace,
      surface: new SolidMaterial(colorToken('surface')),
      card: new SolidMaterial(white),
      overlay: new SolidMaterial(colorToken('surface')),
    },
  },
  overlays: { plain: { scrim: null } },
  defaults: {
    variant: 'blue',
    palette: 'blue',
    appearance: 'light',
    material: 'solid',
    overlay: 'plain',
  },
  components: {
    ...composeKit({
      field,
      panel,
      bar,
      trough: field,
      knob,
      item,
      picked,
      fill: picked,
      check: xpSlots.checkbox,
      separator: slot.style({ material: new SolidMaterial(colorToken('borderSubtle')) }),
      sidebar: slot.style({
        material: vertical(colorToken('controlFillActive'), colorToken('surfaceSecondary')),
      }),
      tab: xpSlots.tabsIndicator,
    }),
    ...defineComponentRecipe(dialogContract, {
      slots: {
        surface: panel,
        title: slot.style({ typography: { fontFamily: 'display', weight: 700, size: 14 } }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(buttonContract, {
      recipe: lunaButtonRecipe,
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: xpSlots.card,
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(checkboxContract, { slots: { box: xpSlots.checkbox } }),
    ...defineComponentRecipe(progressContract, {
      slots: { track: xpSlots.progressTrack, fill: xpSlots.progressFill },
    }),
    ...defineComponentRecipe(tabsContract, {
      slots: { track: xpSlots.tabsTrack, indicator: xpSlots.tabsIndicator },
    }),
    ...defineComponentRecipe(inputContract, {
      slots: {
        field: slot.style({
          material: new SolidMaterial(white),
          border: edge,
          states: { focus: { shadows: XP.buttonFocus } },
          corners: corners(0, 'round'),
        }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(scrollbarContract, {
      slots: {
        track: xpSlots.scrollbarTrack,
        thumb: xpSlots.scrollbarThumb,
        decoration: slot.disabled,
      },
      variantSlots: {
        state: {
          hover: { thumb: xpSlots.scrollbarThumbHover },
          active: { thumb: xpSlots.scrollbarThumbHover },
        },
      },
    }),
  },
});

export const lunaBlue = defineThemePreset({
  id: 'luna-blue',
  name: 'Azure',
  theme: luna,
  selection: { variant: 'blue', palette: 'blue' },
});
export const lunaOlive = defineThemePreset({
  id: 'luna-olive',
  name: 'Olive',
  theme: luna,
  selection: { variant: 'olive', palette: 'olive' },
});
export const lunaSilver = defineThemePreset({
  id: 'luna-silver',
  name: 'Silver',
  theme: luna,
  selection: { variant: 'silver', palette: 'silver' },
});
