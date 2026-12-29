/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { flipped, mapMarkup, turned, turnedRect } from './map.js';
import { normalizeRotation } from '../pdf/types.js';
import type { PhotoEditState } from '../types.js';

/** A photo a quarter further round, with its frame, its lean and what is drawn on it. */
export function quarterTurned(edit: PhotoEditState, by: -90 | 90): PhotoEditState {
  const { transform } = edit;
  const { rotation, crop, vertical, horizontal } = transform;
  // What leaned at the top leans at a side now.
  const lean =
    by === 90
      ? { vertical: horizontal, horizontal: vertical === 0 ? 0 : -vertical }
      : { vertical: horizontal === 0 ? 0 : -horizontal, horizontal: vertical };
  return {
    ...edit,
    transform: {
      ...transform,
      ...lean,
      rotation: normalizeRotation(rotation + by),
      crop: crop && turnedRect(crop, by),
    },
    markup: mapMarkup(edit.markup, turned(by)),
  };
}

/** A photo in a mirror, as it is seen: what leaned to the left leans to the right. */
export function mirrored(edit: PhotoEditState, axis: 'h' | 'v'): PhotoEditState {
  const { transform } = edit;
  const { crop, rotation, straighten, vertical, horizontal } = transform;
  // The picture is mirrored before it is turned.
  const own = rotation === 90 || rotation === 270 ? (axis === 'h' ? 'v' : 'h') : axis;
  const against = (value: number): number => (value === 0 ? 0 : -value);
  return {
    ...edit,
    transform: {
      ...transform,
      ...(own === 'h' ? { flipH: !transform.flipH } : { flipV: !transform.flipV }),
      ...(axis === 'h' ? { horizontal: against(horizontal) } : { vertical: against(vertical) }),
      straighten: against(straighten),
      crop:
        crop &&
        (axis === 'h'
          ? { ...crop, x: 1 - crop.x - crop.width }
          : { ...crop, y: 1 - crop.y - crop.height }),
    },
    markup: mapMarkup(edit.markup, flipped(axis)),
  };
}
