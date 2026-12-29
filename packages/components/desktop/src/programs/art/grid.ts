/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { IconColors, IconLayer } from '@kgx/icons';

/**
 * A line of the grid as it is seen through a thick plate: it leans outwards near the edge, where
 * `spread` makes it wider. Wider and fainter lines on each other are what a soft one looks like.
 */
function gridLine(at: number, stands: boolean, spread: number, lean: number): string {
  const point = (along: number, side: number): string => {
    // 0 in the middle and 1 at the edge of the plate.
    const out = Math.abs(along - 512) / 461;
    const bend = Math.max(0, (out - 0.78) / 0.22) ** 2.2;
    const width = 6 + spread * Math.min(1, Math.max(0, (out - 0.6) / 0.36));
    const across = 512 + (at - 512) * (1 + lean * bend) + side * width * 0.5;
    const [a, b] = [Math.round(along * 10) / 10, Math.round(across * 10) / 10];
    return stands ? `${b} ${a}` : `${a} ${b}`;
  };
  const steps = Array.from({ length: 25 }, (_, index) => 51 + index * 38.42);
  return (
    `M${steps.map((along) => point(along, -1)).join('L')}` +
    `L${steps
      .toReversed()
      .map((along) => point(along, 1))
      .join('L')}Z`
  );
}
/** Sharp in the middle, and gone softly at the edge: how wide a line gets, and how much it covers. */
const GRID_LINES = [
  [0, 0.13, 0],
  [7, 0.03, 0],
  [14, 0.02, 0],
] as const;

/** Lines across the whole plate that lose themselves towards its edges. */
export const softLines = (
  places: readonly number[],
  stands: boolean,
  colors: IconColors,
  { strength, lean }: { readonly strength: number; readonly lean: number },
): readonly IconLayer[] =>
  GRID_LINES.map(([spread, opacity, fade]) => ({
    ...colors,
    path: places.map((at) => gridLine(at, stands, spread, lean)).join(''),
    glow: [512, 512, 500],
    opacity: opacity * strength,
    fade,
  }));
