/* SPDX-License-Identifier: Apache-2.0. */
import { SolidMaterial, colorToken, corners, insets, px, rgba, transparentColor } from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';

const controlRadius = corners(4, 'round');

// WinUI 3 ControlElevationBorderBrush approximation: subtly stronger bottom edge.
export const elevationStroke = {
  width: 1,
  style: 'solid' as const,
  color: colorToken('borderSubtle'),
  sides: { bottom: { width: 1, color: colorToken('border') } },
};

export const fluentButtonRecipe = defineRecipe({
  base: {
    layout: {
      height: px(32),
      padding: insets(0, 12),
      alignItems: 'center',
      justifyContent: 'center',
      gap: px(6),
    },
    material: new SolidMaterial(colorToken('controlFill')),
    border: elevationStroke,
    corners: controlRadius,
    shadows: [{ offsetX: 0, offsetY: 1, blurRadius: 1, color: rgba(0, 0, 0, 0.06) }],
    typography: { fontFamily: 'sans', size: 14, weight: 400, color: colorToken('textPrimary') },
    cursor: 'default',
    selectNone: true,
    transitionMs: 140,
    states: {
      hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
      pressed: {
        material: new SolidMaterial(colorToken('surfaceActive')),
        border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      },
      focus: { border: { width: 2, style: 'solid', color: colorToken('focusRing') } },
      disabled: { opacity: 0.45 },
    },
  },
  variants: {
    variant: {
      filled: {
        material: new SolidMaterial(colorToken('accent')),
        border: {
          width: 1,
          style: 'solid',
          color: colorToken('accent'),
          sides: { bottom: { width: 1, color: rgba(0, 0, 0, 0.22) } },
        },
        typography: { color: colorToken('accentForeground') },
        states: {
          hover: { material: new SolidMaterial(colorToken('accentHover')) },
          pressed: { material: new SolidMaterial(colorToken('accentHover')), opacity: 0.9 },
        },
      },
      plain: {
        material: new SolidMaterial(transparentColor),
        border: { width: 0, style: 'none', color: transparentColor },
        shadows: [],
        states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
      },
      glass: {
        material: new SolidMaterial(colorToken('controlFill')),
        border: elevationStroke,
      },
    },
  },
  defaultVariants: { variant: 'glass' },
});
