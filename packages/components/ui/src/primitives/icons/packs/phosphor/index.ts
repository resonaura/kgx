/* SPDX-License-Identifier: Apache-2.0. */
import { normalizeIconifyEntry } from '../../factories.js';
import type {
  IconifyIconData,
  IconOptionDescriptor,
  IconPackOptions,
  IconProvider,
} from '../../types.js';
import { lucideIconProvider } from '../lucide.js';
import { PH_BOLD } from './bold.js';
import { PH_DUOTONE } from './duotone.js';
import { PH_FILL } from './fill.js';
import { PH_LIGHT } from './light.js';
import { PH_REGULAR } from './regular.js';
import { PH_THIN } from './thin.js';

export type PhosphorWeight = 'thin' | 'light' | 'regular' | 'bold' | 'fill' | 'duotone';

export const PHOSPHOR_OPTIONS: readonly IconOptionDescriptor[] = [
  {
    kind: 'select',
    key: 'weight',
    label: 'Weight',
    defaultValue: 'regular',
    options: [
      { value: 'thin', label: 'Thin' },
      { value: 'light', label: 'Light' },
      { value: 'regular', label: 'Regular' },
      { value: 'bold', label: 'Bold' },
      { value: 'fill', label: 'Fill' },
      { value: 'duotone', label: 'Duotone' },
    ],
  },
];

const WEIGHT_MAPS: Readonly<Record<PhosphorWeight, Readonly<Record<string, IconifyIconData>>>> = {
  thin: PH_THIN,
  light: PH_LIGHT,
  regular: PH_REGULAR,
  bold: PH_BOLD,
  fill: PH_FILL,
  duotone: PH_DUOTONE,
};

export const phosphorIconProvider: IconProvider = {
  id: 'phosphor',
  label: 'Phosphor Icons',
  license: 'MIT',
  options: PHOSPHOR_OPTIONS,
  resolve(name: string, options?: IconPackOptions) {
    const raw = options?.weight;
    const weight: PhosphorWeight =
      raw === 'thin' ||
      raw === 'light' ||
      raw === 'regular' ||
      raw === 'bold' ||
      raw === 'fill' ||
      raw === 'duotone'
        ? raw
        : 'regular';
    const entry = WEIGHT_MAPS[weight][name];
    if (entry) return normalizeIconifyEntry(entry, 256, 256);
    return lucideIconProvider.resolve(name, options);
  },
};
