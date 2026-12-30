/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StyleDesc } from '@kgx/react';

/**
 * What `display: none` is in the engine: hidden from layout, painting, and pointer hit-testing
 * while preserving React state inside the subtree.
 */
export const GONE = {
  display: 'none',
  visibility: 'hidden',
  position: 'absolute',
  width: 0,
  height: 0,
  minWidth: 0,
  minHeight: 0,
  overflowX: 'hidden',
  overflowY: 'hidden',
} as const satisfies StyleDesc;
