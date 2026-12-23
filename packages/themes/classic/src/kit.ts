/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Classic bindings for the extended kit contracts: raised panels and sunken wells on the face
 * colour, navy selection. Everything else (no decoration, square corners) comes from Base.
 */

import {
  SolidMaterial,
  colorToken,
  type ColorValue,
  type ShadowSpec,
  type UiStyleSpec,
} from '@kgx/ir';
import { slot } from '@kgx/theme';
import { composeKit } from '@kgx/theme-base';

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
  const fill = slot.style({ material: new SolidMaterial(b.selection), corners: b.square });
  const item = slot.style({
    corners: b.square,
    states: {
      hover: {
        material: new SolidMaterial(b.selection),
        textColor: b.selectionText,
      },
      pressed: { shadows: b.sunken },
    },
  });
  const bar = slot.style({
    material: new SolidMaterial(b.face),
    corners: b.square,
    border: {
      width: 0,
      style: 'solid',
      color: colorToken('border'),
      sides: {
        top: { width: 1, color: colorToken('materialRim') },
        bottom: { width: 1, color: colorToken('border') },
      },
    },
  });
  const tab = slot.style({
    material: new SolidMaterial(b.face),
    corners: b.square,
    shadows: b.raised.slice(0, 4).filter((s) => !(s.offsetX === -1 && s.offsetY === -1)),
    border: {
      width: 0,
      style: 'solid',
      color: colorToken('materialEdge'),
      sides: {
        top: { width: 1, color: colorToken('materialRim') },
        left: { width: 1, color: colorToken('materialRim') },
        right: { width: 1, color: colorToken('materialEdge') },
      },
    },
  });
  const separator = slot.style({
    material: new SolidMaterial(colorToken('border')),
    corners: b.square,
    border: {
      width: 0,
      style: 'solid',
      color: colorToken('materialRim'),
      sides: { bottom: { width: 1, color: colorToken('materialRim') } },
    },
  });
  const scrollbarTrack = slot.style({
    material: new SolidMaterial(colorToken('borderSubtle')),
    corners: b.square,
  });
  return composeKit({
    panel,
    bar,
    sidebar: well,
    field: well,
    trough,
    knob: pressable,
    tab,
    item,
    picked,
    check: well,
    fill,
    switchOn: slot.style({
      material: new SolidMaterial(b.selection),
      corners: b.square,
      shadows: b.sunken,
    }),
    separator,
    scrollbarTrack,
    scrollbarThumb: pressable,
    scrollbarThumbHover: pressable,
    scrollbarThumbActive: slot.style({
      material: new SolidMaterial(b.selection),
      shadows: b.sunken,
      corners: b.square,
    }),
  });
}
