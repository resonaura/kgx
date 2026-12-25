/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { hueWay, lchToSrgb, rgba, srgbToLch, type ColorValue, type UiTheme } from '@kgx/ir';
import { resolveColorToSrgb } from '@kgx/host';

/** How the button of a window is painted in each of its looks. Gradients go from top to bottom. */
export interface LightPaint {
  readonly glass: readonly ColorValue[];
  readonly flat: ColorValue;
  readonly flatBorder: ColorValue;
  readonly aqua: readonly ColorValue[];
  readonly aquaBorder: ColorValue;
  readonly aquaGlow: ColorValue;
  /** The signs on them. */
  readonly ink: string;
  readonly aquaInk: string;
}

const YELLOW = (95 * Math.PI) / 180;
/** How far a hue turns with lightness: light goes to yellow, and the dark of yellow to orange. */
const TURN = 60 * (Math.PI / 180);

/** All looks of one colour: each part of them is so much lighter or darker, and so much as vivid. */
export function paintLight(color: ColorValue, theme: UiTheme): LightPaint {
  const [red, green, blue] = resolveColorToSrgb(color, theme);
  const { l, c, h } = srgbToLch([red, green, blue]);
  const near = Math.max(0, Math.cos(h - YELLOW));
  // Palettes for text have deep hues. A light is as bright as its hue looks best, yellow the most.
  const bright = Math.max(l, 0.55 + 0.276 * near);
  const way = hueWay(h, YELLOW);
  const step = (lighter: number, vivid: number) => {
    const turn =
      lighter > 0
        ? Math.sign(way) * Math.min(Math.abs(way), TURN * lighter * (1 + 2 * near ** 2))
        : Math.sign(way) * TURN * lighter * near ** 2;
    return lchToSrgb({
      // A bright colour has little room above it, and would be white there.
      l: Math.max(0.2, bright + lighter * (lighter > 0 ? Math.min(1, (1 - bright) / 0.3) : 1)),
      c: c * vivid,
      h: h + turn,
    });
  };
  const paint = (lighter: number, vivid: number, alpha = 1): ColorValue => {
    const [r, g, b] = step(lighter, vivid);
    return rgba(r, g, b, alpha);
  };
  const css = (lighter: number, vivid: number): string => `rgb(${step(lighter, vivid).join(', ')})`;
  return {
    glass: [paint(-0.02, 0.98), paint(-0.02, 0.98), paint(0.07, 0.85)],
    flat: paint(0.03, 0.92),
    flatBorder: paint(-0.055, 0.88),
    aqua: [paint(-0.16, 0.85), paint(-0.04, 0.94), paint(0.066, 0.88), paint(0.155, 0.56)],
    aquaBorder: paint(-0.27, 0.67, 0.85),
    aquaGlow: paint(0.12, 0.7, 0.74),
    ink: css(-0.31, 0.68),
    aquaInk: css(-0.4, 0.53),
  };
}
