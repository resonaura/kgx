/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import type { Rect } from '@kgx/spaces';

export const TOP_REVEAL = 38;
export const SLEEVE_PAD = 5;

/** Both the Wayland client and its frame know the silhouette before the first commit. */
export function phoneRegion(width: number, height: number, expanded = false): Rect {
  return expanded
    ? { x: 0, y: 0, width, height }
    : {
        x: SLEEVE_PAD,
        y: TOP_REVEAL,
        width: Math.max(1, Math.round(width - 2 * SLEEVE_PAD)),
        height: Math.max(1, Math.round(height - TOP_REVEAL - SLEEVE_PAD)),
      };
}
