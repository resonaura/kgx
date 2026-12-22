/* SPDX-License-Identifier: Apache-2.0. */
import { configureIconProvider, createIconifyProvider, strokeWidthOption } from '../factories.js';
import type { IconProvider } from '../types.js';
import { lucideIconProvider, materialSymbolsIconProvider } from './core.js';
import { ATLAS_ICONS } from '../data/atlas.js';
import { CSS_GG_ICONS } from '../data/css-gg.js';
import { EVA_ICONS } from '../data/eva.js';
import { FEATHER_ICONS } from '../data/feather.js';
import { FLOWBITE_ICONS } from '../data/flowbite.js';
import { FLUENT_ICONS } from '../data/fluent.js';
import { HEROICONS_V1_ICONS } from '../data/heroicons-v1.js';
import { HUMBLEICONS_ICONS } from '../data/humbleicons.js';
import { ICONOIR_ICONS } from '../data/iconoir.js';
import { IONICONS_ICONS } from '../data/ionicons.js';
import { MAJESTICONS_ICONS } from '../data/majesticons.js';
import { MINGCUTE_ICONS } from '../data/mingcute.js';
import { MYNAUI_ICONS } from '../data/mynaui.js';
import { RADIX_ICONS } from '../data/radix.js';
import { REMIX_ICONS } from '../data/remix.js';
import { SOLAR_ICONS } from '../data/solar.js';
import { UNICONS_ICONS } from '../data/unicons.js';
import { UNTITLED_UI_ICONS } from '../data/untitled-ui.js';

const outlineFilledFallback = configureIconProvider(materialSymbolsIconProvider, {
  style: 'rounded',
  filled: false,
});
const sharpOutlineFallback = configureIconProvider(materialSymbolsIconProvider, {
  style: 'outlined',
  filled: false,
});
const solidFilledFallback = configureIconProvider(materialSymbolsIconProvider, {
  style: 'rounded',
  filled: true,
});

export const EXTENDED_ICON_PROVIDERS: readonly IconProvider[] = [
  createIconifyProvider({
    id: 'fluent',
    label: 'Fluent System Icons',
    license: 'MIT',
    icons: FLUENT_ICONS,
    fallback: outlineFilledFallback,
  }),
  createIconifyProvider({
    id: 'heroicons-outline',
    label: 'Heroicons v1 (Legacy)',
    license: 'MIT',
    icons: HEROICONS_V1_ICONS,
    options: [strokeWidthOption(2, { min: 1, max: 3, step: 0.25 })],
    defaultStrokeWidth: 2,
    fallback: lucideIconProvider,
  }),
  createIconifyProvider({
    id: 'untitledui',
    label: 'Untitled UI Icons',
    license: 'MIT',
    icons: UNTITLED_UI_ICONS,
    options: [strokeWidthOption(2, { min: 1, max: 3, step: 0.25 })],
    defaultStrokeWidth: 2,
    fallback: lucideIconProvider,
  }),
  createIconifyProvider({
    id: 'atlas',
    label: 'Atlas Icons',
    license: 'ISC',
    icons: ATLAS_ICONS,
    options: [strokeWidthOption(1.5, { min: 1, max: 2.75, step: 0.25 })],
    defaultStrokeWidth: 1.5,
    fallback: lucideIconProvider,
  }),
  createIconifyProvider({
    id: 'feather',
    label: 'Feather Icons',
    license: 'MIT',
    icons: FEATHER_ICONS,
    options: [strokeWidthOption(2, { min: 1, max: 3, step: 0.25 })],
    defaultStrokeWidth: 2,
    fallback: lucideIconProvider,
  }),
  createIconifyProvider({
    id: 'radix',
    label: 'Radix Icons',
    license: 'MIT',
    icons: RADIX_ICONS,
    fallback: sharpOutlineFallback,
  }),
  createIconifyProvider({
    id: 'remix',
    label: 'Remix Icon',
    license: 'Apache-2.0',
    icons: REMIX_ICONS,
    fallback: sharpOutlineFallback,
  }),
  createIconifyProvider({
    id: 'ionicons',
    label: 'Ionicons',
    license: 'MIT',
    icons: IONICONS_ICONS,
    fallback: outlineFilledFallback,
  }),
  createIconifyProvider({
    id: 'iconoir',
    label: 'Iconoir',
    license: 'MIT',
    icons: ICONOIR_ICONS,
    options: [strokeWidthOption(1.5, { min: 1, max: 2.75, step: 0.25 })],
    defaultStrokeWidth: 1.5,
    fallback: lucideIconProvider,
  }),
  createIconifyProvider({
    id: 'mingcute',
    label: 'MingCute Icons',
    license: 'Apache-2.0',
    icons: MINGCUTE_ICONS,
    fallback: outlineFilledFallback,
  }),
  createIconifyProvider({
    id: 'solar',
    label: 'Solar Icons',
    license: 'CC-BY-4.0',
    icons: SOLAR_ICONS,
    options: [strokeWidthOption(1.5, { min: 1, max: 2.75, step: 0.25 })],
    defaultStrokeWidth: 1.5,
    fallback: lucideIconProvider,
  }),
  createIconifyProvider({
    id: 'mynaui',
    label: 'MynaUI Icons',
    license: 'MIT',
    icons: MYNAUI_ICONS,
    options: [strokeWidthOption(1.5, { min: 1, max: 2.75, step: 0.25 })],
    defaultStrokeWidth: 1.5,
    fallback: lucideIconProvider,
  }),
  createIconifyProvider({
    id: 'majesticons',
    label: 'Majesticons',
    license: 'MIT',
    icons: MAJESTICONS_ICONS,
    fallback: solidFilledFallback,
  }),
  createIconifyProvider({
    id: 'unicons',
    label: 'Unicons (IconScout)',
    license: 'Apache-2.0',
    icons: UNICONS_ICONS,
    fallback: outlineFilledFallback,
  }),
  createIconifyProvider({
    id: 'css-gg',
    label: 'css.gg Icons',
    license: 'MIT',
    icons: CSS_GG_ICONS,
    fallback: sharpOutlineFallback,
  }),
  createIconifyProvider({
    id: 'flowbite',
    label: 'Flowbite Icons',
    license: 'MIT',
    icons: FLOWBITE_ICONS,
    options: [strokeWidthOption(2, { min: 1, max: 3, step: 0.25 })],
    defaultStrokeWidth: 2,
    fallback: lucideIconProvider,
  }),
  createIconifyProvider({
    id: 'eva',
    label: 'Eva Icons',
    license: 'MIT',
    icons: EVA_ICONS,
    fallback: outlineFilledFallback,
  }),
  createIconifyProvider({
    id: 'humbleicons',
    label: 'Humbleicons',
    license: 'MIT',
    icons: HUMBLEICONS_ICONS,
    options: [strokeWidthOption(2, { min: 1, max: 3, step: 0.25 })],
    defaultStrokeWidth: 2,
    fallback: lucideIconProvider,
  }),
];
