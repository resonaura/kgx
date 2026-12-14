/* SPDX-License-Identifier: Apache-2.0. */
import { colorToken, mixColor, SolidMaterial, transparentColor, type UiStyleSpec } from '@kgx/ir';

export type ButtonSemanticVariant =
  'primary' | 'secondary' | 'tertiary' | 'ghost' | 'outline' | 'danger' | 'danger-soft';

export type ButtonVariant = 'glass' | 'filled' | 'plain' | ButtonSemanticVariant;

export interface ResolvedButtonVariant {
  readonly baseVariant: 'glass' | 'filled' | 'plain';
  readonly destructive: boolean;
  readonly overrideStyle?: UiStyleSpec;
}

export function resolveButtonVariant(
  variant: ButtonVariant,
  destructive: boolean,
): ResolvedButtonVariant {
  switch (variant) {
    case 'glass':
    case 'filled':
    case 'plain':
      return { baseVariant: variant, destructive };
    case 'primary':
      return { baseVariant: 'filled', destructive };
    case 'danger':
      return { baseVariant: 'filled', destructive: true };
    case 'secondary':
      return { baseVariant: 'glass', destructive };
    case 'tertiary':
      return { baseVariant: 'plain', destructive };
    case 'ghost':
      return {
        baseVariant: 'plain',
        destructive,
        overrideStyle: {
          material: new SolidMaterial(transparentColor),
          border: { width: 0, style: 'none', color: transparentColor },
          states: {
            hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
            pressed: { material: new SolidMaterial(colorToken('surfaceActive')) },
          },
        },
      };
    case 'outline':
      return {
        baseVariant: 'plain',
        destructive,
        overrideStyle: {
          material: new SolidMaterial(transparentColor),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          states: {
            hover: { material: new SolidMaterial(colorToken('surfaceHover')) },
            pressed: { material: new SolidMaterial(colorToken('surfaceActive')) },
          },
        },
      };
    case 'danger-soft':
      return {
        baseVariant: 'plain',
        destructive: false,
        overrideStyle: {
          material: new SolidMaterial(mixColor(transparentColor, colorToken('critical'), 0.14)),
          typography: { color: colorToken('critical') },
          border: { width: 0, style: 'none', color: transparentColor },
          states: {
            hover: {
              material: new SolidMaterial(mixColor(transparentColor, colorToken('critical'), 0.22)),
            },
            pressed: {
              material: new SolidMaterial(mixColor(transparentColor, colorToken('critical'), 0.3)),
            },
          },
        },
      };
  }
}
