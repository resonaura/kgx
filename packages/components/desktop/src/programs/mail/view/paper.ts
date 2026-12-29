/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type ColorValue,
  type TypographyStyle,
  type UiStyleSpec,
} from '@kgx/ir';
import type { Color } from '../html/css.js';
import type { Frame, Look } from '../html/paper.js';

export interface PageLook {
  readonly pictures: Readonly<Record<string, string>>;
  /** The message brings its own colours, so letters without one are black on its paper. */
  readonly own: boolean;
  readonly zoom: number;
  readonly size: number;
  readonly mono: boolean;
  readonly quoteColors: boolean;
  /** How wide the page is. */
  readonly width: number;
  readonly onLink: (url: string) => void;
}
export interface Inside extends PageLook {
  readonly link: ColorValue;
  readonly deep: number;
}

export const value = ({ r, g, b, a }: Color): ColorValue => rgba(r, g, b, a);
export const PLAIN_SIZE = 14;
export const QUOTES = ['hueBlue', 'hueViolet', 'hueGreen', 'hueOrange'] as const;

export function lettersOf(
  look: Look,
  line: number,
  { own, zoom, size, mono, link, deep, quoteColors }: Inside,
): TypographyStyle {
  // What the message says is beside the size of plain text, which the person chooses.
  const scale = (own ? 1 : size / PLAIN_SIZE) * zoom;
  const color = look.color
    ? value(look.color)
    : look.link !== null
      ? link
      : own
        ? rgba(28, 28, 30)
        : deep > 0 && quoteColors
          ? colorToken(QUOTES[(deep - 1) % QUOTES.length] ?? 'hueBlue')
          : colorToken('textPrimary');
  return {
    size: Math.round(look.size * scale * 10) / 10,
    lineHeight: line,
    ...(look.bold ? { weight: 700 } : {}),
    ...(look.italic ? { italic: true } : {}),
    ...(look.mono || mono
      ? { fontFamily: 'mono' }
      : look.serif
        ? { fontFamilyName: 'Georgia, "Noto Serif", "Times New Roman", serif' }
        : {}),
    ...(look.underline || look.strike
      ? {
          decoration: look.strike
            ? look.underline
              ? 'underline line-through'
              : 'line-through'
            : 'underline',
        }
      : {}),
    color,
  };
}

export const BULLET: Look = {
  size: PLAIN_SIZE,
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  mono: false,
  serif: false,
  color: null,
  behind: null,
  link: null,
};

export function frameStyle(
  { behind, padding, round, edges, width, most }: Frame,
  { zoom, own }: Inside,
): UiStyleSpec {
  const [top, right, bottom, left] = padding;
  const [edge] = edges;
  const line = edge?.color
    ? value(edge.color)
    : own
      ? rgba(200, 200, 204)
      : colorToken('borderSubtle');
  const all = edges.every(Boolean);
  return {
    layout: {
      display: 'flex',
      direction: 'column',
      padding: insets(top * zoom, right * zoom, bottom * zoom, left * zoom),
      width:
        typeof width === 'string'
          ? pct(Number.parseFloat(width))
          : width === null
            ? pct(100)
            : px(width * zoom),
      maxWidth: most === null ? pct(100) : px(most * zoom),
      minWidth: px(0),
    },
    ...(behind ? { material: new SolidMaterial(value(behind)) } : {}),
    ...(round > 0 ? { corners: corners(round * zoom, 'round') } : {}),
    ...(all && edge ? { border: { width: edge.width, style: 'solid', color: line } } : {}),
  };
}
