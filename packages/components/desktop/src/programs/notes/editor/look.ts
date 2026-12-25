/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, rgba, type ColorValue, type TypographyStyle } from '@kgx/ir';
import type { Highlight, Kind, Marks } from '../text/types.js';

const SIZES: Readonly<Partial<Record<Kind, number>>> = {
  title: 1.72,
  heading: 1.36,
  subheading: 1.14,
  mono: 0.93,
};
export const LINE = 1.4;

/** What is chosen, ticked or can be pressed in a text has the accent of the whole desktop. */
export const accent = (alpha = 1): ColorValue => colorToken('accent', alpha);
export const ACCENT = accent();
export const CLEAR = rgba(0, 0, 0, 0);

const HIGHLIGHT: Readonly<Record<Highlight, readonly [number, number, number]>> = {
  gold: [255, 196, 0],
  pink: [255, 80, 150],
  orange: [255, 132, 30],
  mint: [0, 200, 150],
  blue: [48, 140, 255],
};
export const highlightColor = (name: Highlight, alpha: number): ColorValue =>
  rgba(...HIGHLIGHT[name], alpha);

export const sizeOf = (kind: Kind, base: number): number =>
  Math.round(base * (SIZES[kind] ?? 1) * 2) / 2;

/** The letters of a line before any marks. */
export const baseOf = (kind: Kind, base: number): TypographyStyle => ({
  size: sizeOf(kind, base),
  lineHeight: LINE,
  weight: kind === 'title' || kind === 'heading' ? 700 : kind === 'subheading' ? 600 : 400,
  ...(kind === 'mono' ? { fontFamily: 'mono' as const } : {}),
});

/** The letters of a piece of a line. */
export function letters(
  base: TypographyStyle,
  marks: Marks,
  link: ColorValue,
  hidden = false,
): TypographyStyle {
  const under = marks.underline || marks.link !== undefined;
  return {
    ...base,
    whiteSpace: 'pre',
    ...(marks.bold ? { weight: 700 } : {}),
    ...(marks.italic ? { italic: true } : {}),
    ...(hidden || !(under || marks.strike)
      ? {}
      : {
          decoration: under
            ? marks.strike
              ? ('underline line-through' as const)
              : ('underline' as const)
            : ('line-through' as const),
        }),
    color: hidden ? CLEAR : marks.link === undefined ? colorToken('textPrimary') : link,
  };
}

/** A number for the size and weight of the letters of a line, to tell widths apart. */
export const lookOf = (kind: Kind, size: number): number => {
  const base = baseOf(kind, size);
  return (base.size ?? 0) * 10_000 + (base.weight ?? 400) + (kind === 'mono' ? 1 : 0);
};
