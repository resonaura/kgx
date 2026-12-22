/* SPDX-License-Identifier: Apache-2.0. */
import { normalizeIconifyEntry, strokeWidthOption } from '../../factories.js';
import type {
  IconifyIconData,
  IconOptionDescriptor,
  IconPackOptions,
  IconProvider,
} from '../../types.js';
import { lucideIconProvider } from '../lucide.js';
import { HI_MICRO } from './micro.js';
import { HI_MINI } from './mini.js';
import { HI_OUTLINE } from './outline.js';
import { HI_SOLID } from './solid.js';

export type HeroiconsVariant = 'outline' | 'solid' | 'mini' | 'micro';

export const HEROICONS_OPTIONS: readonly IconOptionDescriptor[] = [
  {
    kind: 'select',
    key: 'variant',
    label: 'Variant',
    defaultValue: 'outline',
    options: [
      { value: 'outline', label: 'Outline (24px)' },
      { value: 'solid', label: 'Solid (24px)' },
      { value: 'mini', label: 'Mini (20px)' },
      { value: 'micro', label: 'Micro (16px)' },
    ],
  },
  strokeWidthOption(1.5, {
    min: 1,
    max: 2.5,
    step: 0.25,
    when: { key: 'variant', equals: 'outline' },
  }),
];

const VARIANT_MAPS: Readonly<
  Record<
    HeroiconsVariant,
    { readonly icons: Readonly<Record<string, IconifyIconData>>; readonly size: number }
  >
> = {
  outline: { icons: HI_OUTLINE, size: 24 },
  solid: { icons: HI_SOLID, size: 24 },
  mini: { icons: HI_MINI, size: 20 },
  micro: { icons: HI_MICRO, size: 16 },
};

export const heroiconsIconProvider: IconProvider = {
  id: 'heroicons',
  label: 'Heroicons v2',
  license: 'MIT',
  options: HEROICONS_OPTIONS,
  defaultStrokeWidth: 1.5,
  resolve(name: string, options?: IconPackOptions) {
    const raw = options?.variant;
    const variant: HeroiconsVariant =
      raw === 'outline' || raw === 'solid' || raw === 'mini' || raw === 'micro' ? raw : 'outline';
    const { icons, size } = VARIANT_MAPS[variant];
    const entry = icons[name];
    if (entry) return normalizeIconifyEntry(entry, size, size);
    return lucideIconProvider.resolve(name, options);
  },
};
