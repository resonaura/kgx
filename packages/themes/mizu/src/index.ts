/*
 * Mizu: the original Haus visual system, extracted without redesign. Every value below is copied
 * from Haus at the extraction commit (see docs/migration/extraction-manifest.md):
 *   palettes  ← ir/theme.ts THEME_PRESET_DEFINITIONS
 *   geometry  ← ir/theme.ts DEFAULT_THEME_RADII / DEFAULT_THEME_BLUR / DEFAULT_THEME_FONT_FAMILIES
 *   materials ← tokens/controls.ts (extracted verbatim as ./controls.ts)
 *   button    ← primitives/kit/button.tsx (sizes, 0.96 press, 600/46 spring, 160 ms, GlassRim pill 0.6/0.42)
 *   card      ← primitives/kit/card.tsx (radius 24, padding 22, GlassRim card 0.46 / 0.68 hovered)
 * GlassRim and Liquid Glass are not Mizu internals: they come from @kgx/effects and any theme
 * may use them the same way.
 */

import { buttonContract, cardContract, scrollbarContract } from '@kgx/contracts';
import { glassRimEffect, useEffect } from '@kgx/effects';
import {
  DEFAULT_THEME_BLUR,
  DEFAULT_THEME_FONT_FAMILIES,
  DEFAULT_THEME_RADII,
  SolidMaterial,
  THEME_PRESET_DEFINITIONS,
  colorToken,
  corners,
  insets,
  mixColor,
  px,
  rgba,
  transparentColor,
  type ThemeDefinition,
} from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';
import {
  defineComponentRecipe,
  defineTheme,
  defineTokens,
  slot,
  type PaletteSpec,
} from '@kgx/theme';
import {
  CONTROL_SIZES,
  createControlGlassMaterial,
  createGlassSurfaceMaterial,
} from './controls.js';

import { systemColor, systemSpectrum } from './system.js';

export * from './controls.js';
export * from './system.js';

export const mizuTokens = defineTokens({
  control: {
    sm: {
      height: CONTROL_SIZES.sm.height,
      paddingX: CONTROL_SIZES.sm.padX,
      fontSize: CONTROL_SIZES.sm.fontSize,
    },
    md: {
      height: CONTROL_SIZES.md.height,
      paddingX: CONTROL_SIZES.md.padX,
      fontSize: CONTROL_SIZES.md.fontSize,
    },
    lg: {
      height: CONTROL_SIZES.lg.height,
      paddingX: CONTROL_SIZES.lg.padX,
      fontSize: CONTROL_SIZES.lg.fontSize,
    },
  },
  motion: {
    pressedScale: 0.96,
    fillTransitionMs: 160,
    spring: { stiffness: 600, damping: 46 },
  },
  card: { radius: 24, padding: 22, rimOpacity: 0.46, rimOpacityHovered: 0.68 },
  rim: { buttonGlass: 0.6, buttonPlain: 0.42 },
  caret: {
    variant: 'plain',
    color: colorToken('accent'),
    glowRadius: 6,
    glowIntensity: 0.55,
    width: 2,
    animation: 'pulse',
    periodMs: 1060,
    minOpacity: 0,
    cycleMs: 2400,
    hueStart: 240,
    hueSpan: -160,
    saturation: 0.85,
    angle: 180,
  },
  selection: { color: colorToken('accent', 0.35) },
});

/** Charts tell their series apart by these, in this order. */
const SERIES = [
  'hueBlue',
  'hueGreen',
  'hueOrange',
  'hueViolet',
  'hueCyan',
  'hueRose',
  'hueYellow',
  'hueTeal',
] as const;

/** The vivid hues of the system. As text on white, good and doubtful news need the deeper ones. */
export function vividColors(mode: 'light' | 'dark') {
  const hues = systemSpectrum(mode);
  const [chart1, chart2, chart3, chart4, chart5, chart6, chart7, chart8] = SERIES.map(
    (name) => hues[name],
  );
  return {
    ...hues,
    chart1,
    chart2,
    chart3,
    chart4,
    chart5,
    chart6,
    chart7,
    chart8,
    critical: systemColor('Red', mode),
    success: mode === 'dark' ? systemColor('Green', mode) : rgba(0, 137, 50),
    warning: mode === 'dark' ? systemColor('Orange', mode) : rgba(197, 83, 0),
  };
}

/** Haus palette presets carry only color data; geometry comes from the family. */
function paletteOf(id: keyof typeof THEME_PRESET_DEFINITIONS): PaletteSpec {
  const definition: ThemeDefinition = THEME_PRESET_DEFINITIONS[id];
  const { radii: _r, blur: _b, fontFamilies: _f, breakpoints: _bp, ...palette } = definition;
  return { ...palette, overrides: { light: vividColors('light'), dark: vividColors('dark') } };
}

const size = (s: keyof typeof CONTROL_SIZES) => ({
  layout: {
    height: px(CONTROL_SIZES[s].height),
    minHeight: px(CONTROL_SIZES[s].height),
    padding: insets(0, CONTROL_SIZES[s].padX),
  },
  typography: { size: CONTROL_SIZES[s].fontSize },
});

export const mizuButtonRecipe = defineRecipe({
  base: {
    layout: {
      position: 'relative',
      display: 'inline-flex',
      direction: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: px(8),
      flexShrink: 0,
      overflow: 'hidden',
    },
    corners: corners(999, 'round'),
    border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
    typography: { fontFamily: 'sans', weight: 500, lineHeight: 1.2, whiteSpace: 'nowrap' },
    cursor: 'pointer',
    selectNone: true,
    transitionMs: 160,
    states: { focus: { border: { width: 2, style: 'solid', color: colorToken('focusRing') } } },
  },
  variants: {
    size: { sm: size('sm'), md: size('md'), lg: size('lg') },
    variant: {
      // Fills mirror the Haus kit: translucent ink for plain, accent with ±12/15% for filled.
      plain: {
        border: { width: 0, style: 'solid', color: colorToken('materialEdge') },
        material: new SolidMaterial(mixColor(transparentColor, colorToken('textPrimary'), 0.1)),
        states: {
          hover: {
            material: new SolidMaterial(
              mixColor(transparentColor, colorToken('textPrimary'), 0.07),
            ),
          },
        },
      },
      glass: {},
      filled: {
        material: new SolidMaterial(colorToken('controlAccent')),
        states: {
          hover: {
            material: new SolidMaterial(
              mixColor(colorToken('controlAccent'), rgba(255, 255, 255), 0.12),
            ),
          },
          pressed: {
            material: new SolidMaterial(mixColor(colorToken('controlAccent'), rgba(0, 0, 0), 0.15)),
          },
        },
      },
    },
  },
  defaultVariants: { variant: 'plain' },
});

const pillRim = (opacity: number) =>
  slot.effect(useEffect(glassRimEffect, { preset: 'pill', opacity }));

export const mizu = defineTheme({
  id: 'mizu',
  name: 'Mizu',
  tokens: mizuTokens,
  geometry: {
    radii: DEFAULT_THEME_RADII,
    blur: DEFAULT_THEME_BLUR,
    fontFamilies: DEFAULT_THEME_FONT_FAMILIES,
  },
  palettes: {
    kazumi: paletteOf('kazumi'),
    graphite: paletteOf('graphite'),
    warm: paletteOf('warm'),
    ocean: paletteOf('ocean'),
  },
  materials: {
    glass: {
      control: ({ ui, reducedTransparency, liquidGlass }) =>
        createControlGlassMaterial(ui, liquidGlass, reducedTransparency),
      card: ({ ui, reducedTransparency }) =>
        createGlassSurfaceMaterial(ui, {
          variant: 'regular',
          rimPreset: 'none',
          reducedTransparency,
        }),
      cardPlain: new SolidMaterial(colorToken('card')),
    },
    solid: {
      control: ({ ui }) => new SolidMaterial(ui.color('card')),
      card: new SolidMaterial(colorToken('card')),
      cardPlain: new SolidMaterial(colorToken('card')),
    },
  },
  defaults: { palette: 'kazumi', appearance: 'dark', material: 'glass' },
  accessibility: {
    // Mizu drops glass for opaque fills and never mounts the button rim under reduced transparency.
    reducedTransparency: {
      defaults: { material: 'solid' },
      components: {
        ...defineComponentRecipe(buttonContract, {
          slots: { decoration: slot.disabled },
          variantSlots: {
            variant: { glass: { decoration: slot.disabled }, plain: { decoration: slot.disabled } },
          },
        }),
      },
    },
  },
  components: {
    ...defineComponentRecipe(buttonContract, {
      recipe: mizuButtonRecipe,
      slots: { decoration: pillRim(0.6) },
      variantSlots: {
        variant: { plain: { decoration: pillRim(0.42) }, filled: { decoration: slot.disabled } },
      },
    }),
    ...defineComponentRecipe(cardContract, {
      slots: {
        surface: slot.style({
          layout: {
            display: 'flex',
            direction: 'column',
            flexShrink: 0,
            position: 'relative',
            overflow: 'hidden',
            padding: insets(22),
          },
          border: { width: 1, color: colorToken('border') },
          corners: corners(24),
          shadows: [],
        }),
        decoration: slot.effect(useEffect(glassRimEffect, { preset: 'card', opacity: 0.46 })),
      },
    }),
    ...defineComponentRecipe(scrollbarContract, {
      slots: {
        track: slot.style({
          corners: corners(999, 'round'),
          material: new SolidMaterial(colorToken('surfaceElevated', 0.24)),
        }),
        thumb: slot.style({
          corners: corners(999, 'round'),
          material: new SolidMaterial(colorToken('textSecondary', 0.42)),
          border: { width: 0.5, color: colorToken('materialEdge') },
        }),
        decoration: slot.effect(useEffect(glassRimEffect, { preset: 'pill', opacity: 0.42 })),
      },
      variantSlots: {
        state: {
          hover: {
            thumb: slot.style({
              corners: corners(999, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.62)),
              border: { width: 0.5, color: colorToken('materialEdge') },
            }),
          },
          active: {
            thumb: slot.style({
              corners: corners(999, 'round'),
              material: new SolidMaterial(colorToken('accent', 0.85)),
              border: { width: 0.5, color: colorToken('materialEdge') },
            }),
          },
        },
      },
    }),
  },
});
