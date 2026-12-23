/* SPDX-License-Identifier: Apache-2.0. */
import { SolidMaterial, colorToken, corners, insets, px, rgba, transparentColor } from '@kgx/ir';
import { defineRecipe } from '@kgx/styles';

const square = corners(0, 'round');
const revealBorder = { width: 2, style: 'solid' as const, color: colorToken('border') };

export const acrylButtonRecipe = defineRecipe({
  base: {
    layout: {
      height: px(32),
      padding: insets(0, 14),
      alignItems: 'center',
      justifyContent: 'center',
      gap: px(6),
    },
    material: new SolidMaterial(colorToken('controlFill')),
    border: { width: 2, style: 'solid', color: transparentColor },
    corners: square,
    typography: { fontFamily: 'sans', size: 14, weight: 400, color: colorToken('textPrimary') },
    cursor: 'default',
    selectNone: true,
    transitionMs: 120,
    states: {
      // Reveal highlight: sharp 2px illuminated border on hover.
      hover: { border: revealBorder, material: new SolidMaterial(colorToken('surfaceHover')) },
      pressed: {
        material: new SolidMaterial(colorToken('surfaceActive')),
        transform: { scale: 0.985 },
      },
      focus: { border: { width: 2, style: 'solid', color: colorToken('textPrimary') } },
      disabled: { opacity: 0.45 },
    },
  },
  variants: {
    variant: {
      filled: {
        material: new SolidMaterial(colorToken('accent')),
        typography: { color: colorToken('accentForeground') },
        states: {
          hover: {
            material: new SolidMaterial(colorToken('accentHover')),
            border: { width: 2, style: 'solid', color: rgba(255, 255, 255, 0.45) },
          },
          pressed: {
            material: new SolidMaterial(colorToken('accentHover')),
            transform: { scale: 0.985 },
          },
        },
      },
      plain: {
        material: new SolidMaterial(transparentColor),
        states: {
          hover: {
            material: new SolidMaterial(colorToken('surfaceHover')),
            border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
          },
        },
      },
      glass: {
        material: new SolidMaterial(colorToken('controlFill')),
        border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      },
    },
  },
  defaultVariants: { variant: 'glass' },
});
