/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import type { Variant } from '../preview.js';
import { actions } from './actions.js';
import { media } from './canvas.js';
import { feedback } from './feedback.js';
import { inputs } from './inputs.js';
import { layout } from './layout.js';
import { navigation } from './navigation.js';
import { overlays } from './overlays.js';
import { selection } from './selection.js';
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
  ];
}
