/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ImageTransform, MarkupPoint } from '../types.js';
import { leanBack, leanForth } from './lean.js';

interface Size {
  readonly width: number;
  readonly height: number;
}

/** How much a straightened picture grows, so that none of its corners is empty. */
export function fillOf(wide: number, high: number, straighten: number): number {
  const lean = (Math.abs(straighten) * Math.PI) / 180;
  return Math.cos(lean) + Math.sin(lean) * Math.max(wide / high, high / wide);
}

interface View {
  readonly wide: number;
  readonly high: number;
  readonly cut: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly fill: number;
}

function viewOf({ width, height }: Size, { rotation, straighten, crop }: ImageTransform): View {
  const swapped = rotation === 90 || rotation === 270;
  const wide = swapped ? height : width;
  const high = swapped ? width : height;
  const cut = crop ?? { x: 0, y: 0, width: 1, height: 1 };
  return { wide, high, cut, fill: fillOf(wide, high, straighten) };
}

/** Turns a step from the middle, in pixels. */
function spun(dx: number, dy: number, degrees: number): readonly [number, number] {
  const angle = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [dx * cos - dy * sin, dx * sin + dy * cos];
}

/**
 * From a place on the picture as it is seen, 0..1, to the one of the picture as it was read. What
 * is chosen by hand is kept there, so it stays right when the picture is turned or cut later.
 */
export function placeInSource(
  size: Size,
  transform: ImageTransform,
): (point: MarkupPoint) => MarkupPoint {
  const { wide, high, cut, fill } = viewOf(size, transform);
  const { rotation, flipH, flipV, straighten } = transform;
  return ({ x, y }) => {
    const [dx, dy] = spun(
      ((cut.x + x * cut.width - 0.5) * wide) / fill,
      ((cut.y + y * cut.height - 0.5) * high) / fill,
      -straighten,
    );
    const flat = leanBack({ x: 0.5 + dx / wide, y: 0.5 + dy / high }, transform);
    const [u, v] = spun((flat.x - 0.5) * wide, (flat.y - 0.5) * high, -rotation);
    return {
      x: 0.5 + ((flipH ? -1 : 1) * u) / size.width,
      y: 0.5 + ((flipV ? -1 : 1) * v) / size.height,
    };
  };
}

/** The other way: from the picture as it was read to a place on it as it is seen. */
export function placeOnPicture(
  size: Size,
  transform: ImageTransform,
): (point: MarkupPoint) => MarkupPoint {
  const { wide, high, cut, fill } = viewOf(size, transform);
  const { rotation, flipH, flipV, straighten } = transform;
  return ({ x, y }) => {
    const [dx, dy] = spun(
      (flipH ? -1 : 1) * (x - 0.5) * size.width,
      (flipV ? -1 : 1) * (y - 0.5) * size.height,
      rotation,
    );
    const leant = leanForth({ x: 0.5 + dx / wide, y: 0.5 + dy / high }, transform);
    const [u, v] = spun((leant.x - 0.5) * wide, (leant.y - 0.5) * high, straighten);
    return {
      x: (0.5 + (u * fill) / wide - cut.x) / cut.width,
      y: (0.5 + (v * fill) / high - cut.y) / cut.height,
    };
  };
}
