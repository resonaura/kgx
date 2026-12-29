/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SelectiveColor } from '../types.js';

/** Where a colour lies on the wheel, 0..360. */
export const hueOf = (r: number, g: number, b: number): number => {
  const high = Math.max(r, g, b);
  const wide = high - Math.min(r, g, b);
  if (wide <= 0) return 0;
  if (high === r) return (((g - b) / wide) * 60 + 360) % 360;
  return high === g ? ((b - r) / wide) * 60 + 120 : ((r - g) / wide) * 60 + 240;
};

/** The shifts that change something, or null without one. */
export function shiftsOf(selective: readonly SelectiveColor[]): readonly SelectiveColor[] | null {
  const real = selective.filter(
    ({ turn, saturation, brightness }) => turn !== 0 || saturation !== 0 || brightness !== 0,
  );
  return real.length > 0 ? real : null;
}

/** Changes a colour as far as it is close to those that were chosen. */
export function shiftColor(
  r: number,
  g: number,
  b: number,
  shifts: readonly SelectiveColor[],
): [number, number, number] {
  const wide = Math.max(r, g, b) - Math.min(r, g, b);
  if (wide < 4) return [r, g, b];
  const own = hueOf(r, g, b);
  // Grey has no colour of its own, so it changes less.
  const strong = Math.min(1, wide / 48);
  let out: [number, number, number] = [r, g, b];
  for (const { hue, range, turn, saturation, brightness } of shifts) {
    const away = Math.abs(((own - hue + 540) % 360) - 180);
    const near = Math.max(0, 1 - away / Math.max(1, range)) * strong;
    if (near === 0) continue;
    // A turn around the axis of the greys.
    const angle = (turn * near * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle) / Math.sqrt(3);
    const third = (1 - cos) / 3;
    const [x, y, z] = out;
    const turned = [
      x * (cos + third) + y * (third - sin) + z * (third + sin),
      x * (third + sin) + y * (cos + third) + z * (third - sin),
      x * (third - sin) + y * (third + sin) + z * (cos + third),
    ] as const;
    const light = 0.2126 * turned[0] + 0.7152 * turned[1] + 0.0722 * turned[2];
    const full = Math.max(0, 1 + (saturation / 100) * near);
    const lift = 1 + (brightness / 100) * near * 0.7;
    const change = (value: number): number => (light + (value - light) * full) * lift;
    out = [change(turned[0]), change(turned[1]), change(turned[2])];
  }
  return out;
}
