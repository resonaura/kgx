/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  colorToken,
  mixColor,
  rgba,
  type ColorValue,
  type SemanticColorToken,
  type TypographyStyle,
} from '@kgx/ir';
import type {
  DocBlockKind,
  DocFontFamily,
  DocHighlight,
  DocLineSpacing,
  DocMarks,
  DocTextColor,
} from './types.js';

export const DOC_CLEAR = rgba(0, 0, 0, 0);
export const DOC_ACCENT = colorToken('accent');
export const docAccent = (alpha = 1): ColorValue => colorToken('accent', alpha);

/** Unified Apple Notes-inspired typographic hierarchy shared across Notes, Editor & @kgx/ui. */
const KIND_SCALE: Readonly<Partial<Record<DocBlockKind, number>>> = {
  title: 1.72,
  heading: 1.36,
  subheading: 1.14,
  h3: 1.05,
  mono: 0.93,
};

export const DOC_LINE_HEIGHT: DocLineSpacing = 1.4;

/** Highlight swatches backed strictly by KGX semantic theme tokens so every theme adapts. */
const HIGHLIGHT_TOKENS: Readonly<Record<DocHighlight, SemanticColorToken>> = {
  gold: 'hueYellow',
  pink: 'hueRose',
  orange: 'hueOrange',
  mint: 'hueGreen',
  blue: 'hueBlue',
};

const COLOR_HUES: Readonly<Partial<Record<DocTextColor, SemanticColorToken>>> = {
  red: 'hueRed',
  orange: 'hueOrange',
  amber: 'hueAmber',
  green: 'hueGreen',
  teal: 'hueTeal',
  blue: 'hueBlue',
  violet: 'hueViolet',
  pink: 'hueRose',
};

/** Resolves a semantic highlight color token from the active KGX theme. */
export function docHighlightColor(name: DocHighlight, alpha = 1): ColorValue {
  return colorToken(HIGHLIGHT_TOKENS[name], alpha);
}

export function parseDocHexColor(hex: string): ColorValue | null {
  const clean = hex.replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return rgba(r, g, b);
}

export function docTextColor(color: DocTextColor | undefined, customHex?: string): ColorValue {
  if (customHex) {
    const parsed = parseDocHexColor(customHex);
    if (parsed) return parsed;
  }
  if (!color || color === 'default') return colorToken('textPrimary');
  if (color === 'muted') return colorToken('textSecondary');
  const hue = COLOR_HUES[color];
  return hue
    ? mixColor(colorToken(hue), colorToken('textPrimary'), 0.22)
    : colorToken('textPrimary');
}

export function docSizeOfKind(kind: DocBlockKind, base: number): number {
  return Math.round(base * (KIND_SCALE[kind] ?? 1) * 2) / 2;
}

export function docBaseTypography(
  kind: DocBlockKind,
  defaultFont: DocFontFamily = 'sans',
  baseSize = 14,
  spacing: DocLineSpacing = DOC_LINE_HEIGHT,
): TypographyStyle {
  const fontFamily: DocFontFamily = kind === 'mono' ? 'mono' : defaultFont;
  const weight =
    kind === 'title' || kind === 'heading'
      ? 700
      : kind === 'subheading' || kind === 'h3'
        ? 600
        : 400;
  return {
    fontFamily,
    size: docSizeOfKind(kind, baseSize),
    lineHeight: spacing,
    weight,
  };
}

export function docCodeTypography(size: number, lineHeight = 1.55): TypographyStyle {
  return { fontFamily: 'mono', size, lineHeight, weight: 400 };
}

export function docRunTypography(
  base: TypographyStyle,
  marks: DocMarks,
  linkColor: ColorValue,
  hidden = false,
): TypographyStyle {
  const under = marks.underline || marks.link !== undefined;
  const fontFamily = marks.code ? 'mono' : (marks.font ?? base.fontFamily);
  const size =
    marks.size !== undefined
      ? marks.size
      : marks.code
        ? Math.max(10, Math.round((base.size ?? 14) * 0.9 * 2) / 2)
        : base.size;
  return {
    ...base,
    ...(fontFamily ? { fontFamily } : {}),
    ...(size !== undefined ? { size } : {}),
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
    color: hidden
      ? DOC_CLEAR
      : marks.link !== undefined
        ? linkColor
        : docTextColor(marks.color, marks.customColor),
  };
}
