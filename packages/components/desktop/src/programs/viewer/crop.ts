/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { CropRect, MarkupPoint } from './types.js';

/** What the pointer took: sides of the frame, the whole of it, or the empty place outside. */
export type CropGrab =
  | { readonly kind: 'sides'; readonly x: -1 | 0 | 1; readonly y: -1 | 0 | 1 }
  | { readonly kind: 'whole' }
  | { readonly kind: 'new' };

const LEAST = 0.04;
const between = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(high, value));

function sideOf(at: number, start: number, end: number, reach: number): -1 | 0 | 1 | null {
  if (Math.abs(at - start) <= reach) return -1;
  if (Math.abs(at - end) <= reach) return 1;
  return at > start && at < end ? 0 : null;
}

export function grabCrop(crop: CropRect, at: MarkupPoint, reach: MarkupPoint): CropGrab {
  const x = sideOf(at.x, crop.x, crop.x + crop.width, reach.x);
  const y = sideOf(at.y, crop.y, crop.y + crop.height, reach.y);
  if (x === null || y === null) return { kind: 'new' };
  return x === 0 && y === 0 ? { kind: 'whole' } : { kind: 'sides', x, y };
}

function pulled(start: number, size: number, side: -1 | 0 | 1, by: number): [number, number] {
  const end = start + size;
  if (side < 0) {
    const next = between(start + by, 0, end - LEAST);
    return [next, end - next];
  }
  return side > 0 ? [start, between(end + by, start + LEAST, 1) - start] : [start, size];
}

export function pullCrop(
  crop: CropRect,
  grab: CropGrab,
  from: MarkupPoint,
  to: MarkupPoint,
): CropRect {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (grab.kind === 'whole')
    return {
      ...crop,
      x: between(crop.x + dx, 0, 1 - crop.width),
      y: between(crop.y + dy, 0, 1 - crop.height),
    };
  if (grab.kind === 'sides') {
    const [x, width] = pulled(crop.x, crop.width, grab.x, dx);
    const [y, height] = pulled(crop.y, crop.height, grab.y, dy);
    return { x, y, width, height };
  }
  const width = Math.max(LEAST, Math.abs(dx));
  const height = Math.max(LEAST, Math.abs(dy));
  return {
    x: between(Math.min(from.x, to.x), 0, 1 - width),
    y: between(Math.min(from.y, to.y), 0, 1 - height),
    width,
    height,
  };
}
