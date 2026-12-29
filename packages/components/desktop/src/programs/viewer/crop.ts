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

/** The largest frame of a shape inside of another one, around the same middle. */
export function shapedCrop(crop: CropRect, shape: number): CropRect {
  const width = Math.min(crop.width, crop.height * shape);
  const height = width / shape;
  return {
    x: crop.x + (crop.width - width) / 2,
    y: crop.y + (crop.height - height) / 2,
    width,
    height,
  };
}

/**
 * Pulls a frame that keeps its shape. `shape` is its width by its height as they are counted here,
 * in parts of the picture. The corner or the side across from the one that is pulled stays.
 */
export function pullShaped(
  crop: CropRect,
  grab: CropGrab,
  from: MarkupPoint,
  to: MarkupPoint,
  shape: number,
): CropRect {
  if (grab.kind === 'whole') return pullCrop(crop, grab, from, to);
  const free = pullCrop(crop, grab, from, to);
  const right = grab.kind === 'new' ? to.x >= from.x : grab.x >= 0;
  const down = grab.kind === 'new' ? to.y >= from.y : grab.y >= 0;
  const middleX = grab.kind === 'sides' && grab.x === 0;
  const middleY = grab.kind === 'sides' && grab.y === 0;
  // The room there is from the place that stays.
  const base = grab.kind === 'new' ? free : crop;
  const roomX = middleX
    ? 2 * Math.min(base.x + base.width / 2, 1 - base.x - base.width / 2)
    : right
      ? 1 - base.x
      : base.x + base.width;
  const roomY = middleY
    ? 2 * Math.min(base.y + base.height / 2, 1 - base.y - base.height / 2)
    : down
      ? 1 - base.y
      : base.y + base.height;
  const wanted = middleX
    ? free.height * shape
    : middleY
      ? free.width
      : Math.max(free.width, free.height * shape);
  const width = Math.min(wanted, roomX, roomY * shape);
  const height = width / shape;
  const at = (start: number, size: number, own: number, middle: boolean, ahead: boolean): number =>
    middle ? start + (size - own) / 2 : ahead ? start : start + size - own;
  return {
    x: at(base.x, base.width, width, middleX, right),
    y: at(base.y, base.height, height, middleY, down),
    width,
    height,
  };
}
