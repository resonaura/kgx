/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Base bindings for the control contracts: flat opaque surfaces, 1px borders, square corners,
 * and no glass decoration anywhere.
 */

import { SolidMaterial, colorToken, corners, type UiStyleSpec } from '@kgx/ir';
import { slot } from '@kgx/theme';
import { composeKit } from './compose.js';

type Token = Parameters<typeof colorToken>[0];

const square = corners(0, 'round');
const line = { width: 1, style: 'solid' as const, color: colorToken('border') };
const solid = (token: Token) => new SolidMaterial(colorToken(token));

/** A bordered square box with an opaque fill. */
const box = (fill: Token, extra: UiStyleSpec = {}) =>
  slot.style({ material: solid(fill), border: line, corners: square, ...extra });
const flat = (fill: Token) => slot.style({ material: solid(fill), corners: square });

export const baseKit = composeKit({
  field: box('card'),
  panel: box('surfaceElevated', { shadows: [] }),
  bar: box('surface'),
  trough: box('controlFill'),
  fill: flat('controlAccent'),
  knob: box('card', { border: { ...line, color: colorToken('textPrimary') } }),
  item: slot.style({
    corners: square,
    states: { hover: { material: solid('selectionHighlight') } },
  }),
  picked: flat('selectionHighlight'),
  separator: flat('border'),
  check: box('card'),
  critical: slot.style({ corners: square, typography: { color: colorToken('critical') } }),
  scrollbarTrack: flat('surface'),
  scrollbarThumb: box('textMuted'),
  scrollbarThumbHover: box('textSecondary'),
  scrollbarThumbActive: box('textPrimary'),
});
