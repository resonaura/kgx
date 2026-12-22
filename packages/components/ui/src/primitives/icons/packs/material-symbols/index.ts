/* SPDX-License-Identifier: Apache-2.0. */
import { normalizeIconifyEntry } from '../../factories.js';
import type {
  IconifyIconData,
  IconOptionDescriptor,
  IconPackOptions,
  IconProvider,
} from '../../types.js';
import { lucideIconProvider } from '../lucide.js';
import { MS_OUTLINED_FILLED } from './outlined-filled.js';
import { MS_OUTLINED_OUTLINE } from './outlined-outline.js';
import { MS_ROUNDED_FILLED } from './rounded-filled.js';
import { MS_ROUNDED_OUTLINE } from './rounded-outline.js';
import { MS_SHARP_FILLED } from './sharp-filled.js';
import { MS_SHARP_OUTLINE } from './sharp-outline.js';

export type MaterialSymbolsStyle = 'rounded' | 'outlined' | 'sharp';

export const MATERIAL_SYMBOLS_OPTIONS: readonly IconOptionDescriptor[] = [
  {
    kind: 'select',
    key: 'style',
    label: 'Style',
    defaultValue: 'rounded',
    options: [
      { value: 'rounded', label: 'Rounded' },
      { value: 'outlined', label: 'Outlined' },
      { value: 'sharp', label: 'Sharp' },
    ],
  },
  {
    kind: 'boolean',
    key: 'filled',
    label: 'Filled',
    defaultValue: false,
  },
];

const VARIANT_MAPS: Readonly<
  Record<
    MaterialSymbolsStyle,
    {
      readonly outline: Readonly<Record<string, IconifyIconData>>;
      readonly filled: Readonly<Record<string, IconifyIconData>>;
    }
  >
> = {
  rounded: { outline: MS_ROUNDED_OUTLINE, filled: MS_ROUNDED_FILLED },
  outlined: { outline: MS_OUTLINED_OUTLINE, filled: MS_OUTLINED_FILLED },
  sharp: { outline: MS_SHARP_OUTLINE, filled: MS_SHARP_FILLED },
};

export const materialSymbolsIconProvider: IconProvider = {
  id: 'material-symbols',
  label: 'Material Symbols',
  license: 'Apache-2.0',
  options: MATERIAL_SYMBOLS_OPTIONS,
  resolve(name: string, options?: IconPackOptions) {
    const rawStyle = options?.style;
    const style: MaterialSymbolsStyle =
      rawStyle === 'outlined' || rawStyle === 'sharp' || rawStyle === 'rounded'
        ? rawStyle
        : 'rounded';
    const filled = options?.filled === true;
    const table = filled ? VARIANT_MAPS[style].filled : VARIANT_MAPS[style].outline;
    const entry = table[name];
    if (entry) return normalizeIconifyEntry(entry, 24, 24);
    return lucideIconProvider.resolve(name, options);
  },
};
