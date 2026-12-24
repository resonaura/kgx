/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import type { Variant } from '../preview.js';
import { actions } from './actions.js';
import { catalogCategories } from './catalog/index.js';
import { media } from './canvas.js';
import { feedback } from './feedback.js';
import { inputs } from './inputs.js';
import { layout } from './layout.js';
import { navigation } from './navigation.js';
import { overlays } from './overlays.js';
import { selection } from './selection.js';
import { shell } from './shell.js';
import { effects, surfaces } from './surfaces.js';
import { text } from './text.js';
import type { Category } from './types.js';

export type { Category, Specimen } from './types.js';

export function categories(variant: Variant): readonly Category[] {
  return [
    layout,
    text,
    actions(variant),
    inputs,
    selection,
    navigation,
    feedback,
    overlays,
    surfaces,
    effects,
    media,
    ...catalogCategories,
  ];
}

/** What Studio shows: the kit, and the parts of a shell, which the parity report leaves out. */
export const studioCategories = (variant: Variant): readonly Category[] => [
  ...categories(variant),
  shell,
];
