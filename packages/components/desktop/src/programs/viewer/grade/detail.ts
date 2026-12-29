/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { boxBlur } from './blur.js';

type Pixels = Uint8ClampedArray<ArrayBuffer>;

/** Takes the grain out of even places, and leaves the edges: `amount` is 0 to 100. */
export function quieted(
  pixels: Pixels,
  width: number,
  height: number,
  amount: number,
  radius: number,
): Pixels {
  if (amount <= 0) return pixels;
  const soft = boxBlur(pixels, width, height, amount > 50 ? 2 : 1, radius);
  // How different a place may be from those around it and still count as noise.
  const reach = 6 + (amount / 100) * 34;
  const strength = Math.min(1, 0.35 + amount / 120);
  for (let at = 0; at < pixels.length; at += 4) {
    const apart =
      Math.abs((pixels[at] ?? 0) - (soft[at] ?? 0)) +
      Math.abs((pixels[at + 1] ?? 0) - (soft[at + 1] ?? 0)) +
      Math.abs((pixels[at + 2] ?? 0) - (soft[at + 2] ?? 0));
    const even = Math.max(0, 1 - apart / (3 * reach)) * strength;
    if (even === 0) continue;
    for (let ch = at; ch < at + 3; ch += 1) {
      const own = pixels[ch] ?? 0;
      pixels[ch] = own + ((soft[ch] ?? 0) - own) * even;
    }
  }
  return pixels;
}

/** Makes edges stand out: `amount` is 0 to 100. */
export function sharpen(
  pixels: Pixels,
  width: number,
  height: number,
  amount: number,
  radius: number,
): void {
  const soft = boxBlur(pixels, width, height, 1, radius);
  const strength = (amount / 100) * 1.8;
  for (let at = 0; at < pixels.length; at += 1) {
    if (at % 4 === 3) continue;
    const own = pixels[at] ?? 0;
    pixels[at] = own + (own - (soft[at] ?? 0)) * strength;
  }
}
