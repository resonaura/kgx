/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  colorToken,
  mixColor,
  rgba,
  type ColorValue,
  type SemanticColorToken,
  type TypographyStyle,
} from '@kgx/ir';
import { DEFAULT_SYNTAX_THEME, type SyntaxTheme, type SyntaxTokenRole } from '@kgx/ui';
import type {
  BlockKind,
  FontFamily,
  Highlight,
  LineSpacing,
  Marks,
  TextColor,
} from '../model/types.js';

export const CLEAR = rgba(0, 0, 0, 0);
export const ACCENT = colorToken('accent');
export const accent = (alpha = 1): ColorValue => colorToken('accent', alpha);

/** Aligned directly with Notes & @kgx/ui's shared typography hierarchy. */
const KIND_SCALE: Readonly<Partial<Record<BlockKind, number>>> = {
  title: 1.72,
  heading: 1.36,
  subheading: 1.14,
  h3: 1.05,
  mono: 0.93,
};

/** Highlight swatches backed strictly by KGX semantic theme tokens so every theme adapts automatically. */
const HIGHLIGHT_TOKENS: Readonly<Record<Highlight, SemanticColorToken>> = {
  gold: 'hueYellow',
  pink: 'hueRose',
  orange: 'hueOrange',
  mint: 'hueGreen',
  blue: 'hueBlue',
};

const COLOR_HUES: Readonly<Partial<Record<TextColor, SemanticColorToken>>> = {
  red: 'hueRed',
  orange: 'hueOrange',
  amber: 'hueAmber',
  green: 'hueGreen',
  teal: 'hueTeal',
  blue: 'hueBlue',
  violet: 'hueViolet',
  pink: 'hueRose',
};

export function highlightColor(name: Highlight, alpha = 1): ColorValue {
  return colorToken(HIGHLIGHT_TOKENS[name], alpha);
}

export function parseHexColor(hex: string): ColorValue | null {
  const clean = hex.replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return rgba(r, g, b);
}

export function textColorValue(color: TextColor | undefined, customHex?: string): ColorValue {
  if (customHex) {
    const parsed = parseHexColor(customHex);
    if (parsed) return parsed;
  }
  if (!color || color === 'default') return colorToken('textPrimary');
  if (color === 'muted') return colorToken('textSecondary');
  const hue = COLOR_HUES[color];
  return hue
    ? mixColor(colorToken(hue), colorToken('textPrimary'), 0.22)
    : colorToken('textPrimary');
}

export function sizeOfKind(kind: BlockKind, base: number): number {
  return Math.round(base * (KIND_SCALE[kind] ?? 1) * 2) / 2;
}

export function baseTypography(
  kind: BlockKind,
  defaultFont: FontFamily,
  baseSize: number,
  spacing: LineSpacing = 1.4,
): TypographyStyle {
  const fontFamily: FontFamily = kind === 'mono' ? 'mono' : defaultFont;
  const weight =
    kind === 'title' || kind === 'heading'
      ? 700
      : kind === 'subheading' || kind === 'h3'
        ? 600
        : 400;
  return {
    fontFamily,
    size: sizeOfKind(kind, baseSize),
    lineHeight: spacing,
    weight,
  };
}

export function codeTypography(size: number, lineHeight = 1.55): TypographyStyle {
  return {
    fontFamily: 'mono',
    size,
    lineHeight,
    weight: 400,
  };
}

export function richPieceTypography(
  base: TypographyStyle,
  marks: Marks,
  linkColor: ColorValue,
  hidden = false,
): TypographyStyle {
  const under = marks.underline || marks.link !== undefined;
  const fontFamily = marks.code ? 'mono' : (marks.font ?? base.fontFamily);
  const size = marks.size ?? (marks.code ? Math.max(10, (base.size ?? 14) - 1) : base.size);
  const color = hidden
    ? CLEAR
    : marks.link !== undefined
      ? linkColor
      : textColorValue(marks.color, marks.customColor);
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
    color,
  };
}

/** Resolves syntax token style strictly from the active `SyntaxTheme` (backed by KGX theme tokens). */
export function syntaxPieceTypography(
  base: TypographyStyle,
  role: SyntaxTokenRole | undefined,
  syntaxTheme: SyntaxTheme = DEFAULT_SYNTAX_THEME,
  hidden = false,
  invisible = false,
): TypographyStyle {
  const entry = role ? (syntaxTheme[role] ?? syntaxTheme.plain) : syntaxTheme.plain;
  return {
    ...base,
    whiteSpace: 'pre',
    ...(entry.weight !== undefined ? { weight: entry.weight } : {}),
    color: hidden ? CLEAR : invisible ? colorToken('textMuted', 0.45) : entry.color,
  };
}

export function lookKeyOf(kind: BlockKind, font: FontFamily, size: number): number {
  const base = baseTypography(kind, font, size);
  const fontCode = base.fontFamily === 'mono' ? 2 : base.fontFamily === 'display' ? 1 : 0;
  return (base.size ?? 0) * 10_000 + (base.weight ?? 400) * 10 + fontCode;
}
