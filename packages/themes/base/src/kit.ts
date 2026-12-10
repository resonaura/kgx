/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Base bindings for the extended kit contracts: flat opaque surfaces, 1px borders, square
 * corners, and no glass decoration anywhere.
 */

import {
  menuContract,
  popoverContract,
  progressContract,
  segmentedContract,
  selectContract,
  sheetContract,
  sidebarContract,
  sliderContract,
  stepperContract,
  tabsContract,
  toolbarContract,
} from '@kazumigx/contracts';
import {
  SolidMaterial,
  colorToken,
  corners,
  transparentColor,
  type UiStyleSpec,
} from '@kazumigx/ir';
import { defineComponentRecipe, slot } from '@kazumigx/theme';

const square = corners(0, 'round');
const line = { width: 1, style: 'solid' as const, color: colorToken('border') };
const solid = (token: Parameters<typeof colorToken>[0]) => new SolidMaterial(colorToken(token));

/** A bordered square box with an opaque fill. */
const box = (fill: Parameters<typeof colorToken>[0], extra: UiStyleSpec = {}) =>
  slot.style({ material: solid(fill), border: line, corners: square, ...extra });
const flat = (fill: Parameters<typeof colorToken>[0]) =>
  slot.style({ material: solid(fill), corners: square });
const highlightable = slot.style({
  corners: square,
  states: { hover: { material: solid('selectionHighlight') } },
});
const clear = slot.style({ material: new SolidMaterial(transparentColor), corners: square });
const off = { decoration: slot.disabled } as const;

export const baseKit = {
  ...defineComponentRecipe(sliderContract, {
    slots: { rail: box('controlFill'), fill: flat('controlAccent'), thumb: box('card'), ...off },
  }),
  ...defineComponentRecipe(progressContract, {
    slots: { track: box('controlFill'), fill: flat('controlAccent') },
  }),
  ...defineComponentRecipe(selectContract, { slots: { field: box('card'), ...off } }),
  ...defineComponentRecipe(popoverContract, {
    slots: { surface: box('surfaceElevated', { shadows: [] }), option: highlightable, ...off },
    variantSlots: { state: { active: { option: flat('selectionHighlight') } } },
  }),
  ...defineComponentRecipe(segmentedContract, {
    slots: { track: box('controlFill'), indicator: box('card'), segment: clear, ...off },
  }),
  ...defineComponentRecipe(tabsContract, {
    slots: { track: box('controlFill'), indicator: box('card'), segment: clear, ...off },
  }),
  ...defineComponentRecipe(menuContract, {
    slots: {
      surface: box('surfaceElevated', { shadows: [] }),
      item: highlightable,
      separator: flat('border'),
      ...off,
    },
    variantSlots: { state: { active: { item: flat('selectionHighlight') } } },
  }),
  ...defineComponentRecipe(sheetContract, {
    slots: { surface: box('surfaceElevated', { shadows: [] }), handle: flat('border'), ...off },
  }),
  ...defineComponentRecipe(stepperContract, {
    slots: { field: box('card'), button: highlightable, separator: flat('border'), ...off },
  }),
  ...defineComponentRecipe(toolbarContract, { slots: { group: box('surface'), ...off } }),
  ...defineComponentRecipe(sidebarContract, {
    slots: { surface: box('surface'), item: highlightable, separator: flat('border'), ...off },
    variantSlots: { state: { active: { item: flat('selectionHighlight') } } },
  }),
};
