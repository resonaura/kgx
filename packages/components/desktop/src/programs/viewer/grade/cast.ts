/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { presetById } from '../presets.js';
import type { ColorAdjustments, PhotoEditState } from '../types.js';

type Pixels = Uint8Array | Uint8ClampedArray;

/** How far the whole picture leans to one colour: its mean against grey, for red, green and blue. */
export function castOf(pixels: Pixels): readonly [number, number, number] {
  const step = Math.max(1, Math.floor(pixels.length / 4 / 20_000)) * 4;
  let [r, g, b, count] = [0, 0, 0, 0];
  for (let at = 0; at + 3 < pixels.length; at += step) {
    if ((pixels[at + 3] ?? 0) < 8) continue;
    r += pixels[at] ?? 0;
    g += pixels[at + 1] ?? 0;
    b += pixels[at + 2] ?? 0;
    count += 1;
  }
  if (count === 0) return [0, 0, 0];
  const grey = (r + g + b) / 3 / count;
  return [r / count - grey, g / count - grey, b / count - grey];
}

const within = (value: number): number => Math.round(Math.max(-100, Math.min(100, value)));

/**
 * The warmth and the tint under which a colour of the picture comes out grey. They are found from
 * what the grade does: it adds to red and blue against each other, and to both against green.
 */
export function balanceFor(
  [r, g, b]: readonly [number, number, number],
  edit: PhotoEditState,
): Pick<ColorAdjustments, 'warmth' | 'tint'> {
  const { adjustments, presetIntensity } = edit;
  const preset = presetById(edit.preset);
  const part = (own: number, ofPreset = 0): number => own + ofPreset * presetIntensity;
  const strong =
    2 ** (part(adjustments.exposure, preset.exposure) / 65) *
    Math.max(0, 1 + part(adjustments.contrast, preset.contrast) / 100);
  return {
    warmth: within(((b - r) * strong) / 1.1 - (preset.warmth ?? 0) * presetIntensity),
    tint: within(((g - (r + b) / 2) * strong) / 0.67 - (preset.tint ?? 0) * presetIntensity),
  };
}
