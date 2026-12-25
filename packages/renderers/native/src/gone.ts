/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StyleDesc } from '@kgx/react';

/**
 * What `display: none` is in the engine, which knows only boxes that are there: one that takes no
 * room, paints nothing and is not under the pointer. What is inside keeps its state.
 */
export const GONE = {
  display: 'flex',
  visibility: 'hidden',
  position: 'absolute',
  width: 0,
  height: 0,
  minWidth: 0,
  minHeight: 0,
  overflowX: 'hidden',
  overflowY: 'hidden',
} as const satisfies StyleDesc;
