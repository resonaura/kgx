/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/i18n.js';
import type { Form, MeterSpace } from './color.js';

export const SPACE_NAMES: Readonly<Record<MeterSpace, Message>> = {
  native: 'Display native values',
  srgb: 'Display in sRGB',
  p3: 'Display in P3',
  adobe: 'Display in Adobe RGB',
  generic: 'Display in Generic RGB',
  rec2020: 'Display in BT.2020',
  lab: 'Display in L*a*b*',
};
export const FORM_NAMES: Readonly<Record<Form, Message>> = {
  decimal: 'as Decimal',
  hex: 'as Hexadecimal',
  percent: 'as Percentage',
};
