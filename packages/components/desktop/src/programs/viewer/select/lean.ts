/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ImageTransform, MarkupPoint } from '../types.js';

type Lean = Pick<ImageTransform, 'vertical' | 'horizontal'>;

/** How strongly the far side is drawn together, for a lean of -45 to 45. */
const pullOf = (lean: number): number => (Math.max(-45, Math.min(45, lean)) / 45) * 0.42;

export const isUpright = ({ vertical, horizontal }: Lean): boolean =>
  vertical === 0 && horizontal === 0;

/**
 * A plane that leans away from the eye. `along` is the way that it leans, both from -1 to 1 from the
 * middle. The leaning picture is as much larger as it takes to leave no corner empty.
 */
function back(along: number, across: number, lean: number): readonly [number, number] {
  const pull = pullOf(lean);
  const by = (1 - Math.abs(pull)) / (1 + pull * along);
  return [along * by, across * by];
}

function forth(along: number, across: number, lean: number): readonly [number, number] {
  const pull = pullOf(lean);
  const left = 1 - Math.abs(pull);
  const own = along / (left - pull * along);
  return [own, (across * (1 + pull * own)) / left];
}

/** From a place on the leaning picture to the one that is seen there, both 0..1. */
export function leanBack({ x, y }: MarkupPoint, { vertical, horizontal }: Lean): MarkupPoint {
  const [u, v] = back(x * 2 - 1, y * 2 - 1, horizontal);
  const [w, z] = back(v, u, vertical);
  return { x: (z + 1) / 2, y: (w + 1) / 2 };
}

export function leanForth({ x, y }: MarkupPoint, { vertical, horizontal }: Lean): MarkupPoint {
  const [v, u] = forth(y * 2 - 1, x * 2 - 1, vertical);
  const [w, z] = forth(u, v, horizontal);
  return { x: (w + 1) / 2, y: (z + 1) / 2 };
}

/** Draws a picture as it leans, a line of pixels after another: each of them only grows. */
export function leanInto(
  context: CanvasRenderingContext2D,
  from: CanvasImageSource,
  width: number,
  height: number,
  lean: number,
  way: 'vertical' | 'horizontal',
): void {
  const long = way === 'vertical' ? height : width;
  const wide = way === 'vertical' ? width : height;
  for (let line = 0; line < long; line += 1) {
    const [start, edge] = back((line / long) * 2 - 1, 1, lean);
    const [end] = back(((line + 1) / long) * 2 - 1, 1, lean);
    const at = ((start + 1) / 2) * long;
    const thick = Math.max(0.5, ((end - start) / 2) * long);
    const side = ((1 - edge) / 2) * wide;
    if (way === 'vertical')
      context.drawImage(from, side, at, edge * wide, thick, 0, line, width, 1);
    else context.drawImage(from, at, side, thick, edge * wide, line, 0, 1, height);
  }
}
