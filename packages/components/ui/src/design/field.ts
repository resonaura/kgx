/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { inputContract } from '@kazumigx/contracts';
import {
  colorToken,
  mergeStyleSpecs,
  type ColorValue,
  type GlassRimStyle,
  type UiStyleSpec,
} from '@kazumigx/ir';
import { decoration, pxOf, surface, themed, withPolicyMaterial, type Decoration } from './apply.js';
import type { DesignState } from './resolve.js';
import { intentSelection, slotSkin } from './slots.js';

export interface FieldDesignInput {
  readonly design: DesignState;
  readonly size: string;
  readonly focused: boolean;
  readonly disabled: boolean;
  /** Layout the field needs (row, height, padding). */
  readonly structure: UiStyleSpec;
  /** The Haus look: material, corners, border (focus-aware), text color. */
  readonly kitLook: UiStyleSpec;
  readonly kitRim: GlassRimStyle | null;
}

export interface FieldDesign {
  readonly style: UiStyleSpec;
  readonly decoration: Decoration;
  /** Text colour of a bound `placeholder` slot; undefined keeps the host's default. */
  readonly placeholder?: ColorValue;
}

const KIT_FOCUS = { width: 2, style: 'solid', color: colorToken('focusRing') } as const;

/**
 * Text-field skin from the theme's `input` contract. Focus lives on the inner text input, so a
 * themed field shows its `states.focus` border (or the kit's ring) while focused.
 */
export function designField(input: FieldDesignInput): FieldDesign {
  const component = input.design.resolved.component(inputContract.name);
  const selection = intentSelection(component, { size: input.size });
  const skin = slotSkin(component, 'field', selection);
  let style = surface(input.structure, input.kitLook, skin);
  if (themed(skin)) {
    style = withPolicyMaterial(style, input.design.resolved, ['field', 'control']);
    style = mergeStyleSpecs(style, {
      typography: {
        ...style.typography,
        color:
          style.typography?.color ?? colorToken(input.disabled ? 'placeholder' : 'textPrimary'),
      },
    });
    if (input.focused)
      style = mergeStyleSpecs(style, { border: style.states?.focus?.border ?? KIT_FOCUS });
  }
  const height = pxOf(style.layout?.height);
  const corner = style.corners?.topLeft;
  const deco = decoration(slotSkin(component, 'decoration', selection), input.kitRim);
  const rim =
    deco.rim && themed(skin) && height
      ? { ...deco.rim, radiusPx: Math.round(Math.min(corner ?? 0, height / 2)) }
      : deco.rim;
  const hint = slotSkin(component, 'placeholder', selection);
  const placeholder = hint.kind === 'skin' ? hint.style.typography?.color : undefined;
  return { style, decoration: { ...deco, rim }, ...(placeholder ? { placeholder } : {}) };
}
