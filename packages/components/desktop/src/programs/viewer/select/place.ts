/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ImageTransform, MarkupPoint } from '../types.js';

interface Size {
  readonly width: number;
  readonly height: number;
}

/** How much a straightened picture grows, so that none of its corners is empty. */
export function fillOf(wide: number, high: number, straighten: number): number {
  const lean = (Math.abs(straighten) * Math.PI) / 180;
  return Math.cos(lean) + Math.sin(lean) * Math.max(wide / high, high / wide);
}

/**
 * From a place on the picture as it is seen, 0..1, to the one of the picture as it was read. What
 * is chosen by hand is kept there, so it stays right when the picture is turned or cut later.
 */
export function placeInSource(
  size: Size,
  { rotation, flipH, flipV, straighten, crop }: ImageTransform,
): (point: MarkupPoint) => MarkupPoint {
  const swapped = rotation === 90 || rotation === 270;
  const wide = swapped ? size.height : size.width;
  const high = swapped ? size.width : size.height;
  const fill = fillOf(wide, high, straighten);
  const cut = crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const angle = (-(straighten + rotation) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return ({ x, y }) => {
    const dx = ((cut.x + x * cut.width - 0.5) * wide) / fill;
    const dy = ((cut.y + y * cut.height - 0.5) * high) / fill;
    const u = dx * cos - dy * sin;
    const v = dx * sin + dy * cos;
    return {
      x: 0.5 + ((flipH ? -1 : 1) * u) / size.width,
      y: 0.5 + ((flipV ? -1 : 1) * v) / size.height,
    };
  };
}

/** The other way: from the picture as it was read to a place on it as it is seen. */
export function placeOnPicture(
  size: Size,
  { rotation, flipH, flipV, straighten, crop }: ImageTransform,
): (point: MarkupPoint) => MarkupPoint {
  const swapped = rotation === 90 || rotation === 270;
  const wide = swapped ? size.height : size.width;
  const high = swapped ? size.width : size.height;
  const fill = fillOf(wide, high, straighten);
  const cut = crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const angle = ((straighten + rotation) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return ({ x, y }) => {
    const u = (flipH ? -1 : 1) * (x - 0.5) * size.width;
    const v = (flipV ? -1 : 1) * (y - 0.5) * size.height;
    return {
      x: (0.5 + ((u * cos - v * sin) * fill) / wide - cut.x) / cut.width,
      y: (0.5 + ((u * sin + v * cos) * fill) / high - cut.y) / cut.height,
    };
  };
}
