/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type ColorValue } from '@kgx/ir';
import type { Paper } from '../library/types.js';

const HUES: Readonly<Record<Paper, ColorValue>> = {
  yellow: colorToken('hueYellow'),
  blue: colorToken('hueCyan'),
  green: colorToken('hueGreen'),
  pink: colorToken('hueRose'),
  purple: colorToken('hueViolet'),
  gray: colorToken('textSecondary'),
};
const FAINT: Readonly<Record<Paper, number>> = {
  yellow: 0.42,
  blue: 0.3,
  green: 0.34,
  pink: 0.3,
  purple: 0.3,
  gray: 0.24,
};

export const hueOf = (paper: Paper): ColorValue => HUES[paper];
/** The color over the white of the paper. */
export const tintOf = (paper: Paper, more = 1): ColorValue => {
  const hue = HUES[paper];
  return hue.kind === 'token' ? colorToken(hue.name, FAINT[paper] * more) : hue;
};
