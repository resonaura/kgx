/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ViewerState } from '../session-state.js';

export type SizeUnit = 'px' | 'percent' | 'cm' | 'in' | 'mm' | 'pt';
export interface PixelSize {
  readonly width: number;
  readonly height: number;
}

/** Canvases have no longer side anywhere. */
export const LONGEST = 16_384;
const PER_INCH: Readonly<Record<string, number>> = { cm: 2.54, mm: 25.4, in: 1, pt: 72 };

/** What a side of `pixels` is called in the unit. `base` is the side before the change. */
export function toUnit(pixels: number, unit: SizeUnit, base: number, dpi: number): number {
  if (unit === 'px') return Math.round(pixels);
  const shown = unit === 'percent' ? (pixels / base) * 100 : (pixels / dpi) * (PER_INCH[unit] ?? 1);
  return Math.round(shown * 100) / 100;
}

export function fromUnit(value: number, unit: SizeUnit, base: number, dpi: number): number {
  if (unit === 'px') return value;
  return unit === 'percent' ? (value / 100) * base : (value / (PER_INCH[unit] ?? 1)) * dpi;
}

/** A side that a picture can have. */
export const fitting = (pixels: number): number =>
  Math.max(1, Math.min(LONGEST, Math.round(pixels)));

/** The picture turned and cut, before its size is changed. */
export function baseSize({ bitmap, photoEdit }: ViewerState): PixelSize | null {
  if (!bitmap) return null;
  const { width, height } = bitmap.whole ?? bitmap;
  const { rotation, crop } = photoEdit.transform;
  const [wide, high] = rotation % 180 === 0 ? [width, height] : [height, width];
  return { width: wide * (crop?.width ?? 1), height: high * (crop?.height ?? 1) };
}

/** About how large the file becomes: as much for a pixel as it takes now. */
export function guessBytes({ size, bitmap }: ViewerState, next: PixelSize): number {
  const { width, height } = bitmap?.whole ?? bitmap ?? { width: 1, height: 1 };
  return Math.round((size / (width * height)) * next.width * next.height);
}
