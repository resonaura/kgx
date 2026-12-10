/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { buttonContract } from '@kazumigx/contracts';
import {
  SolidMaterial,
  colorToken,
  insets,
  mergeStyleSpecs,
  pct,
  px,
  type ColorValue,
  type GlassRimStyle,
  type UiStyleSpec,
  type UiTheme,
} from '@kazumigx/ir';
import { buttonInk } from '../primitives/kit/button/contrast.js';
import {
  decoration,
  disabledLook,
  pxOf,
  solidColorOf,
  surface,
  themed,
  withoutInteraction,
  withPolicyMaterial,
  type Decoration,
} from './apply.js';
import type { DesignState } from './resolve.js';
import {
  intentSelection,
  recipeStyle,
  slotSkin,
  themeHandles,
  type VariantSelection,
} from './slots.js';

export interface ButtonDesignInput {
  readonly design: DesignState;
  readonly ui: UiTheme;
  readonly variant: 'glass' | 'filled' | 'plain';
  readonly size: string;
  readonly destructive: boolean;
  readonly tint: ColorValue | undefined;
  readonly fullWidth: boolean;
  readonly iconOnly: boolean;
  readonly inactive: boolean;
  readonly disabled: boolean;
  /** The Haus skin, drawn when the theme has no button recipe. */
  readonly kitSkin: UiStyleSpec;
  /** The Haus rim for this variant, or null where Haus draws none. */
  readonly kitRim: GlassRimStyle | null;
  /** A plain button inside a group: the group draws the decoration, the button none. */
  readonly grouped?: boolean;
}

export interface ButtonDesign {
  readonly root: UiStyleSpec | undefined;
  readonly surface: UiStyleSpec;
  readonly label: UiStyleSpec | undefined;
  readonly leading: UiStyleSpec | undefined;
  readonly labelColor: ColorValue;
  readonly decoration: Decoration;
}

function styleOf(design: DesignState, slot: string, selection: VariantSelection) {
  const skin = slotSkin(design.resolved.component(buttonContract.name), slot, selection);
  return skin.kind === 'skin' ? skin.style : undefined;
}

/** Button skin from the active theme's `button` contract (recipe, slots, material policy). */
export function designButton(input: ButtonDesignInput): ButtonDesign {
  const { design, ui, variant, size, destructive, tint } = input;
  const component = design.resolved.component(buttonContract.name);
  const selection = intentSelection(component, {
    variant,
    size,
    tone: destructive ? 'critical' : undefined,
  });
  const recipe = recipeStyle(component, selection);
  const structure: UiStyleSpec = {
    layout: {
      position: 'relative',
      display: 'inline-flex',
      direction: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      overflow: 'hidden',
      ...(input.fullWidth ? { width: pct(100) } : {}),
    },
  };
  // Without a recipe the kit keeps its own skin; with one, the recipe is the whole skin.
  const surfaceSkin = slotSkin(component, 'surface', selection);
  let style = surface(structure, input.kitSkin, surfaceSkin, recipe);
  if (themed(surfaceSkin, recipe)) {
    // `glass` means the theme's control material (Mizu's is palette-dependent glass); other
    // intents draw only what the recipe declares, so a ghost style stays unfilled.
    if (variant === 'glass') style = withPolicyMaterial(style, design.resolved, ['control']);
    const recipeTint = tint ?? (destructive ? colorToken('critical') : undefined);
    const toneHandled = destructive && themeHandles(component, 'tone', 'critical');
    if (recipeTint && !toneHandled) {
      style =
        variant === 'filled'
          ? mergeStyleSpecs(style, { material: new SolidMaterial(recipeTint) })
          : mergeStyleSpecs(style, { typography: { color: recipeTint } });
    }
    if (input.iconOnly) {
      const height = pxOf(style.layout?.height);
      style = mergeStyleSpecs(style, {
        layout: { padding: insets(0), ...(height ? { width: px(height) } : {}) },
      });
    }
    // Disabled takes the theme's disabled look; loading only stops hover/pressed feedback.
    style = input.disabled
      ? disabledLook(style, true, 0.35)
      : input.inactive
        ? withoutInteraction(style)
        : style;
  }
  const fill = solidColorOf(style);
  const labelColor =
    style.typography?.color ??
    (fill && variant === 'filled' ? buttonInk(fill, ui) : colorToken('textPrimary'));
  const deco: Decoration =
    input.grouped && variant === 'plain'
      ? { rim: null }
      : decoration(slotSkin(component, 'decoration', selection), input.kitRim);
  const height = pxOf(style.layout?.height);
  const corner = style.corners?.topLeft;
  const radiusPx = height ? Math.round(Math.min(corner ?? height / 2, height / 2)) : undefined;
  return {
    root: styleOf(design, 'root', selection),
    surface: style,
    label: styleOf(design, 'label', selection),
    leading: styleOf(design, 'leading', selection),
    labelColor,
    decoration:
      deco.rim && themed(surfaceSkin, recipe) && radiusPx !== undefined
        ? { ...deco, rim: { ...deco.rim, radiusPx } }
        : deco,
  };
}
