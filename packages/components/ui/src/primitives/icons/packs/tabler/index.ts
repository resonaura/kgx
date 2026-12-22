/* SPDX-License-Identifier: Apache-2.0. */
import { normalizeIconifyEntry, strokeWidthOption } from '../../factories.js';
import type {
  IconifyIconData,
  IconOptionDescriptor,
  IconPackOptions,
  IconProvider,
} from '../../types.js';
import { lucideIconProvider } from '../lucide.js';
import { TB_FILLED } from './filled.js';
import { TB_OUTLINE } from './outline.js';

export type TablerVariant = 'outline' | 'filled';

export const TABLER_OPTIONS: readonly IconOptionDescriptor[] = [
  {
    kind: 'select',
    key: 'variant',
    label: 'Variant',
    defaultValue: 'outline',
    options: [
      { value: 'outline', label: 'Outline' },
      { value: 'filled', label: 'Filled' },
    ],
  },
  strokeWidthOption(2, {
    min: 1,
    max: 2.75,
    step: 0.25,
    when: { key: 'variant', equals: 'outline' },
  }),
];

const OUTLINE_MAP: Readonly<Record<string, IconifyIconData>> = TB_OUTLINE;
const FILLED_MAP: Partial<Readonly<Record<string, IconifyIconData>>> = TB_FILLED;

export const tablerIconProvider: IconProvider = {
  id: 'tabler',
  label: 'Tabler Icons',
  license: 'MIT',
  options: TABLER_OPTIONS,
  defaultStrokeWidth: 2,
  resolve(name: string, options?: IconPackOptions) {
    const filled = options?.variant === 'filled';
    const entry = (filled ? FILLED_MAP[name] : undefined) ?? OUTLINE_MAP[name];
    if (entry) return normalizeIconifyEntry(entry, 24, 24);
    return lucideIconProvider.resolve(name, options);
  },
};
