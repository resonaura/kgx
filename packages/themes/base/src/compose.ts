/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Builds a theme's bindings for every control contract from a handful of primitive looks, so a
 * theme styles the whole kit, not just the components it was drawn for. Themes override single
 * contracts by spreading their own recipe after `composeKit(...)`.
 */

import {
  checkboxContract,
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
  switchContract,
  tabsContract,
  toolbarContract,
} from '@kgx/contracts';
import { defineComponentRecipe, slot, type SlotBinding } from '@kgx/theme';

export interface KitLooks {
  /** Text wells: select and stepper fields. */
  readonly field: SlotBinding;
  /** Floating surfaces: popovers, menus, sheets. */
  readonly panel: SlotBinding;
  /** Docked chrome: toolbar groups, sidebars. */
  readonly bar: SlotBinding;
  /** Recessed tracks: slider rail, progress track, segmented and tab wells, switch off. */
  readonly trough: SlotBinding;
  /** The accent run: slider and progress fill, switch on. */
  readonly fill: SlotBinding;
  /** Raised knobs: slider and switch thumbs, the segmented indicator. */
  readonly knob: SlotBinding;
  readonly switchTrack?: SlotBinding;
  readonly switchThumb?: SlotBinding;
  readonly sliderThumb?: SlotBinding;
  readonly indicator?: SlotBinding;
  readonly sidebar?: SlotBinding;
  readonly rail?: SlotBinding;
  /** The selected tab. Defaults to `knob`. */
  readonly tab?: SlotBinding;
  /** Hoverable rows and stepper buttons. */
  readonly item: SlotBinding;
  /** The active or selected row. */
  readonly picked: SlotBinding;
  readonly separator: SlotBinding;
  /** Checkbox box (set the glyph through `typography.color`). */
  readonly check: SlotBinding;
  /**
   * Checked and indeterminate box. A variant outranks a child theme's plain slot, so leave it
   * out in layers other themes extend unless they all restyle it too.
   */
  readonly checked?: SlotBinding;
  /** Switch track when on. Defaults to `fill`. */
  readonly switchOn?: SlotBinding;
  /** Destructive menu rows. */
  readonly critical?: SlotBinding;
  /** Optional custom scrollbar track and thumb looks; default to trough / knob. */
  readonly scrollbarTrack?: SlotBinding;
  readonly scrollbarThumb?: SlotBinding;
  readonly scrollbarThumbHover?: SlotBinding;
  readonly scrollbarThumbActive?: SlotBinding;
}

const off = { decoration: slot.disabled } as const;

export function composeKit(looks: KitLooks) {
  const tab = looks.tab ?? looks.knob;
  return {
    ...defineComponentRecipe(checkboxContract, {
      slots: { box: looks.check },
      ...(looks.checked
        ? {
            variantSlots: {
              state: { checked: { box: looks.checked }, indeterminate: { box: looks.checked } },
            },
          }
        : {}),
    }),
    ...defineComponentRecipe(switchContract, {
      slots: {
        track: looks.switchTrack ?? looks.trough,
        thumb: looks.switchThumb ?? looks.knob,
        ...off,
      },
      variantSlots: { state: { on: { track: looks.switchOn ?? looks.fill } } },
    }),
    ...defineComponentRecipe(sliderContract, {
      slots: {
        rail: looks.rail ?? looks.trough,
        fill: looks.fill,
        thumb: looks.sliderThumb ?? looks.knob,
        ...off,
      },
    }),
    ...defineComponentRecipe(progressContract, {
      slots: { track: looks.trough, fill: looks.fill },
    }),
    ...defineComponentRecipe(selectContract, { slots: { field: looks.field, ...off } }),
    ...defineComponentRecipe(popoverContract, {
      slots: { surface: looks.panel, option: looks.item, ...off },
      variantSlots: {
        state: { active: { option: looks.picked }, selected: { option: looks.picked } },
      },
    }),
    ...defineComponentRecipe(segmentedContract, {
      slots: {
        track: looks.trough,
        indicator: looks.indicator ?? looks.knob,
        segment: looks.item,
        ...off,
      },
    }),
    ...defineComponentRecipe(tabsContract, {
      slots: { track: looks.trough, indicator: tab, segment: looks.item, ...off },
    }),
    ...defineComponentRecipe(menuContract, {
      slots: { surface: looks.panel, item: looks.item, separator: looks.separator, ...off },
      variantSlots: {
        state: { active: { item: looks.picked } },
        ...(looks.critical ? { tone: { critical: { item: looks.critical } } } : {}),
      },
    }),
    ...defineComponentRecipe(sheetContract, {
      slots: { surface: looks.panel, handle: looks.separator, ...off },
    }),
    ...defineComponentRecipe(stepperContract, {
      slots: { field: looks.field, button: looks.item, separator: looks.separator, ...off },
    }),
    ...defineComponentRecipe(toolbarContract, { slots: { group: looks.bar, ...off } }),
    ...defineComponentRecipe(sidebarContract, {
      slots: {
        surface: looks.sidebar ?? looks.bar,
        item: looks.item,
        separator: looks.separator,
        ...off,
      },
      variantSlots: { state: { active: { item: looks.picked } } },
    }),
    ...defineComponentRecipe(scrollbarContract, {
      slots: {
        track: looks.scrollbarTrack ?? looks.trough,
        thumb: looks.scrollbarThumb ?? looks.knob,
        ...off,
      },
      variantSlots: {
        state: {
          hover: { thumb: looks.scrollbarThumbHover ?? looks.scrollbarThumb ?? looks.picked },
          active: { thumb: looks.scrollbarThumbActive ?? looks.scrollbarThumb ?? looks.fill },
        },
      },
    }),
  };
}
