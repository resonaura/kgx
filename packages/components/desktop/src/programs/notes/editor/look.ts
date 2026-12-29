/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type ColorValue, type TypographyStyle } from '@kgx/ir';
import {
  DOC_ACCENT,
  DOC_CLEAR,
  DOC_LINE_HEIGHT,
  docAccent,
  docBaseTypography,
  docHighlightColor,
  docSizeOfKind,
} from '@kgx/ui';
import type { Face, Highlight, Ink, Kind, Marks } from '../text/types.js';

export const LINE = DOC_LINE_HEIGHT;

/** What is chosen, ticked or can be pressed in a text has the accent of the whole desktop. */
export const accent = docAccent;
export const ACCENT = DOC_ACCENT;
export const CLEAR = DOC_CLEAR;

/** Highlight swatches backed strictly by KGX semantic theme tokens via @kgx/ui's shared engine. */
export const highlightColor = (name: Highlight, alpha: number): ColorValue =>
  docHighlightColor(name, alpha);

export const sizeOf = (kind: Kind, base: number): number => docSizeOfKind(kind, base);

/** The letters of a line before any marks. */
export const baseOf = (kind: Kind, base: number): TypographyStyle =>
  docBaseTypography(kind, 'sans', base, LINE);

const FACES = {
  mono: { fontFamily: 'mono' },
  serif: { fontFamilyName: 'Georgia, "Noto Serif", "Times New Roman", serif' },
  rounded: { fontFamilyName: 'ui-rounded, Nunito, "SF Pro Rounded", sans-serif' },
} as const satisfies Readonly<Record<Face, TypographyStyle>>;
const INK: Readonly<Record<Ink, ColorValue>> = {
  red: colorToken('hueRed'),
  orange: colorToken('hueOrange'),
  yellow: colorToken('hueYellow'),
  green: colorToken('hueGreen'),
  teal: colorToken('hueTeal'),
  blue: colorToken('hueBlue'),
  violet: colorToken('hueViolet'),
  rose: colorToken('hueRose'),
  gray: colorToken('textSecondary'),
};
export const inkColor = (ink: Ink): ColorValue => INK[ink];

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
    ...(marks.face ? FACES[marks.face] : {}),
    ...(marks.scale ? { size: (base.size ?? 14) * marks.scale } : {}),
    ...(hidden || !(under || marks.strike)
      ? {}
      : {
          decoration: under
            ? marks.strike
              ? ('underline line-through' as const)
              : ('underline' as const)
            : ('line-through' as const),
        }),
    color: hidden
      ? CLEAR
      : marks.link !== undefined
        ? link
        : marks.ink
          ? INK[marks.ink]
          : colorToken('textPrimary'),
  };
}

/** A number for the size and weight of the letters of a line, to tell widths apart. */
export const lookOf = (kind: Kind, size: number): number => {
  const base = baseOf(kind, size);
  return (base.size ?? 0) * 10_000 + (base.weight ?? 400) + (kind === 'mono' ? 1 : 0);
};
