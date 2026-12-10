/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { checkboxContract } from '@kazumigx/contracts';
import {
  colorToken,
  mergeStyleSpecs,
  type ColorValue,
  type UiStyleSpec,
  type UiTheme,
} from '@kazumigx/ir';
import { buttonInk } from '../primitives/kit/button/contrast.js';
import { solidColorOf, surface, themed, withPolicyMaterial } from './apply.js';
import type { DesignState } from './resolve.js';
import { intentSelection, slotSkin } from './slots.js';

export interface CheckboxDesignInput {
  readonly design: DesignState;
  readonly ui: UiTheme;
  readonly state: 'checked' | 'unchecked' | 'indeterminate';
  /** Size, alignment and interaction behaviour (opacity, cursor, focus/pressed states). */
  readonly structure: UiStyleSpec;
  /** The Haus look: accent/field fill, corners, border, glyph color. */
  readonly kitLook: UiStyleSpec;
  readonly kitGlyph: ColorValue;
}

export interface CheckboxDesign {
  readonly box: UiStyleSpec;
  readonly glyph: ColorValue;
  readonly label: UiStyleSpec | undefined;
}

/**
 * Checkbox skin from the theme's `checkbox` contract. Slots resolve with the variant selection
 * `{ state }`, so a theme can bind `variantSlots.state.checked.box` for a checked look.
 */
export function designCheckbox(input: CheckboxDesignInput): CheckboxDesign {
  const component = input.design.resolved.component(checkboxContract.name);
  const selection = intentSelection(component, { state: input.state });
  const skin = slotSkin(component, 'box', selection);
  let box = surface(input.structure, input.kitLook, skin);
  if (themed(skin)) box = withPolicyMaterial(box, input.design.resolved, ['field', 'control']);
  const indicator = slotSkin(component, 'indicator', selection);
  const fill = solidColorOf(box);
  const glyph = !themed(skin)
    ? input.kitGlyph
    : ((indicator.kind === 'skin' ? indicator.style.typography?.color : undefined) ??
      box.typography?.color ??
      (fill ? buttonInk(fill, input.ui) : colorToken('textPrimary')));
  const label = slotSkin(component, 'label', selection);
  return {
    box: mergeStyleSpecs(box, { typography: { ...box.typography, color: glyph } }),
    glyph,
    label: label.kind === 'skin' ? label.style : undefined,
  };
}
