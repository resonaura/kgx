/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { appIconContourRadius, hue, type IconColors, type IconLayer } from '@kgx/icons';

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
  [0, 0.14, 0.15],
  [12, 0.035, 0.9],
  [26, 0.03, 0.9],
  [42, 0.022, 0.9],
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

/** The outline of the plate, this far inside of its edge. */
const outline = (inset: number): string => {
  const points = Array.from({ length: 120 }, (_, step) => {
    const angle = (step * Math.PI) / 60;
    const r = appIconContourRadius(angle, inset);
    return `${(512 + r * Math.cos(angle)).toFixed(1)} ${(512 + r * Math.sin(angle)).toFixed(1)}`;
  });
  return `M${points.join('L')}Z`;
};
/** The light that a thick plate of glass gathers all around its edge. */
export const glassEdge: readonly IconLayer[] = [6, 12, 19, 27, 36, 46, 58, 72].map((inset) => ({
  path: outline(0) + outline(inset),
  evenOdd: true,
  run: [260, 60, 764, 964],
  light: hue('paper'),
  tintable: 0.5,
  opacity: 0.034,
  fade: 0.5,
}));
