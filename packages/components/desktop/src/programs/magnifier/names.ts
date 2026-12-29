/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/i18n.js';
import type { OpticSource } from '../../core/optics/port.js';
import type { Tint } from './model/filters.js';
import type { ReaderFace } from './model/keep.js';
import type { Paper } from './model/palette.js';
import { SIGNS } from './icons.js';

export const TINT_NAMES: Readonly<Record<Tint, Message>> = {
  none: 'None',
  yellow: 'Yellow on Black',
  blue: 'Blue on Yellow',
  white: 'White on Blue',
  green: 'Green on Black',
  red: 'Red on Black',
};
export const PAPER_NAMES: Readonly<Record<Paper, Message>> = {
  system: 'Automatic',
  light: 'White',
  sepia: 'Sepia',
  gray: 'Gray',
  dark: 'Black',
  yellow: 'Yellow on Black',
  blue: 'Blue on Yellow',
};
export const FACE_NAMES: Readonly<Record<ReaderFace, Message>> = {
  sans: 'System',
  serif: 'Serif',
  rounded: 'Rounded',
  mono: 'Monospaced',
};

/** A camera has a name of its own as soon as it may be used. */
export const sourceName = (
  { kind, name }: OpticSource,
  t: (text: Message, values?: Readonly<Record<string, string>>) => string,
): string => {
  if (kind === 'screen') return t('Screen Region');
  if (kind === 'camera') return name ?? t('Camera');
  return name === undefined ? t('Desk View') : t('Desk View: {name}', { name });
};
export const sourceIcon = ({ kind }: OpticSource) => SIGNS[kind];
