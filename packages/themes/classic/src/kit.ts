/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Classic bindings for the extended kit contracts: raised panels and sunken wells on the face
 * colour, navy selection. Everything else (no decoration, square corners) comes from Base.
 */

import {
  menuContract,
  popoverContract,
  progressContract,
  scrollbarContract,
  segmentedContract,
  selectContract,
  sheetContract,
  sidebarContract,
  sliderContract,
  stepperContract,
  tabsContract,
  toolbarContract,
} from '@kgx/contracts';
import { SolidMaterial, type ColorValue, type ShadowSpec, type UiStyleSpec } from '@kgx/ir';
import { defineComponentRecipe, slot } from '@kgx/theme';

export interface ClassicBevel {
  readonly face: ColorValue;
  readonly well: ColorValue;
  readonly selection: ColorValue;
  readonly selectionText: ColorValue;
  readonly raised: readonly ShadowSpec[];
  readonly sunken: readonly ShadowSpec[];
  readonly square: NonNullable<UiStyleSpec['corners']>;
}

export function classicKit(b: ClassicBevel) {
  const panel = slot.style({
    material: new SolidMaterial(b.face),
    shadows: b.raised,
    corners: b.square,
  });
  const well = slot.style({
    material: new SolidMaterial(b.well),
    shadows: b.sunken,
    corners: b.square,
  });
  const trough = slot.style({
    material: new SolidMaterial(b.face),
    shadows: b.sunken,
    corners: b.square,
  });
  const picked = slot.style({
    material: new SolidMaterial(b.selection),
    corners: b.square,
    typography: { color: b.selectionText },
  });
  const pressable = slot.style({
    material: new SolidMaterial(b.face),
    shadows: b.raised,
    corners: b.square,
    states: { pressed: { shadows: b.sunken } },
  });
  return {
    ...defineComponentRecipe(sliderContract, { slots: { rail: trough, thumb: pressable } }),
    ...defineComponentRecipe(progressContract, {
      slots: { track: well, fill: slot.style({ material: new SolidMaterial(b.selection) }) },
    }),
    ...defineComponentRecipe(selectContract, { slots: { field: well } }),
    ...defineComponentRecipe(popoverContract, {
      slots: { surface: panel },
      variantSlots: { state: { active: { option: picked }, selected: { option: picked } } },
    }),
    ...defineComponentRecipe(segmentedContract, { slots: { track: trough, indicator: pressable } }),
    ...defineComponentRecipe(tabsContract, { slots: { track: trough, indicator: panel } }),
    ...defineComponentRecipe(menuContract, {
      slots: { surface: panel },
      variantSlots: { state: { active: { item: picked } } },
    }),
    ...defineComponentRecipe(sheetContract, { slots: { surface: panel } }),
    ...defineComponentRecipe(stepperContract, { slots: { field: well, button: pressable } }),
    ...defineComponentRecipe(toolbarContract, { slots: { group: panel } }),
    ...defineComponentRecipe(sidebarContract, {
      slots: { surface: panel },
      variantSlots: { state: { active: { item: picked } } },
    }),
    ...defineComponentRecipe(scrollbarContract, {
      slots: { track: well, thumb: pressable },
      variantSlots: {
        state: {
          hover: { thumb: pressable },
          active: {
            thumb: slot.style({
              material: new SolidMaterial(b.selection),
              shadows: b.raised,
              corners: b.square,
            }),
          },
        },
      },
    }),
  };
}
