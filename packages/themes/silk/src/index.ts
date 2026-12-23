/* SPDX-License-Identifier: Apache-2.0. */
import {
  buttonContract,
  cardContract,
  dialogContract,
  inputContract,
  windowContract,
} from '@kgx/contracts';
import {
  BackdropMaterial,
  SolidMaterial,
  colorToken,
  corners,
  insets,
  mixColor,
  px,
  rgba,
  transparentColor,
  type SemanticColorToken,
  type UiStyleSpec,
} from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import { defineComponentRecipe, extendTheme, slot, type MaterialContext } from '@kgx/theme';
import { base, composeKit, rgb, surfaceScale } from '@kgx/theme-base';

const pill = corners(999, 'round');
const solid = (name: SemanticColorToken, opacity?: number) =>
  new SolidMaterial(colorToken(name, opacity));
const hairline = { width: 1, style: 'solid' as const, color: colorToken('border') };
const focus = { border: { ...hairline, width: 2, color: colorToken('focusRing') } };
const lift = [
  { offsetX: 0, offsetY: 1, blurRadius: 3, color: rgba(0, 0, 0, 0.1) },
  { offsetX: 0, offsetY: 6, blurRadius: 18, color: rgba(0, 0, 0, 0.06) },
] as const;
const bare = new SolidMaterial(transparentColor);
const colored = (bg: SemanticColorToken, fg: SemanticColorToken): UiStyleSpec => ({
  material: solid(bg),
  typography: { color: colorToken(fg) },
});
const softInk = mixColor(colorToken('accent'), colorToken('textPrimary'), 0.45);

export const silkButtonRecipe = defineRecipe({
  base: {
    layout: { alignItems: 'center', justifyContent: 'center', gap: px(6) },
    corners: pill,
    typography: { fontFamily: 'sans', weight: 500 },
    cursor: 'pointer',
    selectNone: true,
    transitionMs: 140,
    states: {
      focus,
      pressed: { transform: { scale: 0.97 } },
      disabled: { opacity: 0.5, cursor: 'not-allowed' },
    },
  },
  variants: {
    variant: {
      primary: {
        ...colored('accent', 'accentForeground'),
        states: { hover: { material: solid('accentHover') } },
      },
      secondary: {
        material: solid('surfaceSecondary'),
        typography: { color: softInk },
        states: { hover: { material: solid('surfaceHover') } },
      },
      tertiary: {
        ...colored('surfaceSecondary', 'textPrimary'),
        states: { hover: { material: solid('surfaceHover') } },
      },
      outline: {
        material: bare,
        border: hairline,
        states: { hover: { material: solid('surfaceSecondary') } },
      },
      ghost: { states: { hover: { material: solid('controlFill') } } },
      danger: { ...colored('critical', 'criticalForeground'), states: { hover: { opacity: 0.9 } } },
      'danger-soft': {
        material: solid('critical', 0.14),
        typography: { color: mixColor(colorToken('critical'), colorToken('textPrimary'), 0.38) },
      },
    },
    size: {
      sm: { layout: { height: px(30), padding: insets(0, 12) }, typography: { size: 12 } },
      md: { layout: { height: px(36), padding: insets(0, 16) }, typography: { size: 14 } },
      lg: { layout: { height: px(44), padding: insets(0, 20) }, typography: { size: 16 } },
    },
  },
  defaultVariants: { variant: 'primary', size: 'md' },
});
const field = slot.style({
  corners: corners(12),
  material: solid('surfaceSecondary'),
  states: { focus, hover: { material: solid('surfaceHover') } },
});
const tile = (name: SemanticColorToken, radius: number, extra: UiStyleSpec = {}) =>
  slot.style({ corners: corners(radius, 'round'), material: solid(name), ...extra });
const panel = tile('surfaceElevated', 18, {
  shadows: lift,
  border: { ...hairline, color: colorToken('borderSubtle') },
});
const thumb = slot.style({
  corners: pill,
  material: new SolidMaterial(rgb(0xffffff)),
  shadows: lift,
});
const onAccent = tile('accent', 5, { typography: { color: colorToken('accentForeground') } });
const bubble = tile('card', 999, { shadows: [lift[0]] });
const item = slot.style({
  corners: corners(9),
  states: { hover: { material: solid('surfaceHover') }, focus },
});
const pick = tile('surfaceHover', 9, {
  typography: { weight: 600, color: colorToken('textPrimary') },
});
const bar = tile('surfaceSecondary', 999);
const sidebar = tile('surface', 0);
const tint = colorToken('surfaceElevated');
const overlay = ({ reducedTransparency }: MaterialContext) =>
  reducedTransparency
    ? new SolidMaterial(tint)
    : new BackdropMaterial(
        { blurRadius: 16, saturation: 1.1, tintColor: tint, tintOpacity: 0.88 },
        { fallbackColor: tint },
      );

export const silk = extendTheme(base, {
  id: 'silk',
  name: 'Silk',
  family: 'silk',
  geometry: {
    radii: { control: 999, field: 12, inset: 9, card: 18, panel: 22, pill: 999 },
    fontFamilies: {
      sans: 'Inter, system-ui, sans-serif',
      display: 'Inter, system-ui, sans-serif',
      mono: 'ui-monospace, monospace',
    },
    blur: { sm: 4, md: 10, lg: 20, glass: 16 },
  },
  tokens: {
    desktop: { folder: 'soft', folderTint: -1 },
    control: {
      height: { sm: 30, md: 36, lg: 44 },
      paddingX: { sm: 12, md: 16, lg: 20 },
      fontSize: { sm: 12, md: 14, lg: 16 },
    },
  },
  palettes: {
    azure: {
      id: 'azure',
      name: 'Azure',
      neutral: { hue: 275, chroma: 0.004 },
      accent: { mode: 'chromatic', hue: 254, chroma: 0.19 },
      overrides: {
        light: {
          ...surfaceScale({
            canvas: 0xf6f6f8,
            surface: 0xffffff,
            inset: 0xeaeaef,
            ink: 0x18181b,
            muted: 0x61616d,
            outline: 0x73737d,
            accent: 0x0069cf,
            hover: 0x005bb9,
          }),
          border: rgb(0xd9d9df),
          surfaceHover: rgb(0xe1e1e7),
          focusRing: rgb(0x0072dc),
          critical: rgb(0xc92b40),
          switchTrack: rgb(0xb9bac4),
        },
        dark: {
          ...surfaceScale({
            canvas: 0x09090b,
            surface: 0x19191d,
            inset: 0x27272b,
            ink: 0xf6f6f8,
            muted: 0xa8a8b2,
            outline: 0x878792,
            accent: 0x0073de,
            hover: 0x0067ca,
          }),
          border: rgb(0x38383e),
          surfaceElevated: rgb(0x212125),
          surfaceHover: rgb(0x343439),
          focusRing: rgb(0x50acff),
          critical: rgb(0xcb2840),
          switchTrack: rgb(0x52525c),
        },
      },
    },
  },
  materials: {
    solid: { field: solid('surfaceSecondary') },
    blurred: {
      overlay,
      field: solid('surfaceSecondary'),
      card: solid('card'),
      surface: solid('surface'),
      control: solid('controlFill'),
    },
  },
  defaults: { palette: 'azure', appearance: 'light', material: 'solid', overlay: 'plain' },
  components: {
    ...composeKit({
      field,
      panel,
      bar,
      sidebar,
      knob: thumb,
      indicator: bubble,
      tab: bubble,
      trough: bar,
      switchTrack: tile('switchTrack', 999),
      rail: tile('sliderRail', 999),
      fill: tile('controlAccent', 999),
      item,
      picked: pick,
      separator: tile('border', 0),
      check: tile('surfaceSecondary', 5, { border: hairline, states: { focus } }),
      checked: onAccent,
      scrollbarTrack: slot.style({ material: bare, corners: pill }),
      scrollbarThumb: slot.style({ corners: pill, material: solid('textMuted', 0.55) }),
      scrollbarThumbHover: tile('textMuted', 999),
      scrollbarThumbActive: tile('textSecondary', 999),
    }),
    ...defineComponentRecipe(buttonContract, {
      recipe: silkButtonRecipe,
      intents: {
        variant: {
          plain: { variant: 'ghost' },
          filled: { variant: 'primary' },
          glass: { variant: 'outline' },
        },
        tone: { critical: { variant: 'danger' } },
      },
      slots: { decoration: slot.disabled },
    }),
    ...defineComponentRecipe(inputContract, { slots: { field, decoration: slot.disabled } }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: tile('card', 18, { shadows: lift, layout: { padding: insets(16) } }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(dialogContract, {
      slots: {
        surface: slot.style({ corners: corners(22), shadows: lift }),
        title: slot.style({ typography: { weight: 600, size: 18 } }),
        decoration: slot.disabled,
      },
    }),
    ...defineComponentRecipe(windowContract, {
      slots: {
        controls: tile('surfaceSecondary', 999, {
          layout: { width: px(26), height: px(26) },
          states: {
            hover: { material: solid('surfaceHover') },
            pressed: { transform: { scale: 0.94 } },
          },
        }),
        frame: tile('surface', 22, { border: hairline, shadows: lift }),
        titlebar: tile('surface', 0),
        caption: slot.style({ typography: { weight: 600, size: 15 } }),
        decoration: slot.disabled,
      },
    }),
  },
});
