/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * KGX themes drive the kit through component contracts: pass `design` to `HausUiProvider`.
 */

export type { DesignSelection, DesignSource, DesignState } from './resolve.js';
export { recipeStyle, rimFromParams, slotSkin, type SlotSkin } from './slots.js';
export { SkinRim, createSkin, rimStyle, structureOf, useSkin, type Skin } from './skin.js';
