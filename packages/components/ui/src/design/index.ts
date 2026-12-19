/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * KGX themes drive the kit through component contracts: pass `design` to `KgxUiProvider`.
 */

export { resolveCaretStyleSetting, resolveSelectionColorSetting } from './caret.js';
export type { DesignSelection, DesignSource, DesignState } from './resolve.js';
export { recipeStyle, rimFromParams, slotSkin, type SlotSkin } from './slots.js';
export { SkinRim, createSkin, rimStyle, structureOf, useSkin, type Skin } from './skin.js';
