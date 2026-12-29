/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  tableBlock,
  textBlock,
  type Alignment,
  type Block,
  type Face,
  type Ink,
  type Marks,
  type Run as Letters,
} from '../../notes/text/types.js';
import type { Color } from './css.js';
import { isGap } from './look.js';
import { paperOf, type Inline, type Look, type Part } from './paper.js';

const INKS: readonly (readonly [ink: Ink, hue: number])[] = [
  ['red', 5],
  ['orange', 30],
  ['yellow', 47],
  ['green', 125],
  ['teal', 185],
  ['blue', 215],
  ['violet', 265],
  ['rose', 337],
  ['red', 360],
];

/** The nearest of the colours that a letter can have. Black and white are those of the window. */
export function inkOf({ r, g, b }: Color): Ink | undefined {
  const [most, least] = [Math.max(r, g, b), Math.min(r, g, b)];
  const span = most - least;
  if (span < 28) return least > 80 && most < 190 ? 'gray' : undefined;
  const part =
    most === r ? ((g - b) / span + 6) % 6 : most === g ? (b - r) / span + 2 : (r - g) / span + 4;
  const hue = part * 60;
  return INKS.toSorted((one, other) => Math.abs(one[1] - hue) - Math.abs(other[1] - hue))[0]?.[0];
}

function marksOf(look: Look, base: number): Marks {
  const face: Face | undefined = look.mono ? 'mono' : look.serif ? 'serif' : undefined;
  const scale = Math.round((look.size / base) * 100) / 100;
  const ink = look.color && look.link === null ? inkOf(look.color) : undefined;
  return {
    ...(look.bold ? { bold: true } : {}),
    ...(look.italic ? { italic: true } : {}),
    ...(look.underline && look.link === null ? { underline: true } : {}),
    ...(look.strike ? { strike: true } : {}),
    ...(look.link === null ? {} : { link: look.link }),
    ...(face ? { face } : {}),
    ...(scale >= 0.5 && scale <= 4 && Math.abs(scale - 1) > 0.04 ? { scale } : {}),
    ...(ink ? { ink } : {}),
  };
}

interface How {
  readonly quote: boolean;
  readonly indent: number;
  readonly base: number;
  readonly pictureOf: (source: string) => string | null;
}

function linesOf(inlines: readonly Inline[], { base, pictureOf }: How): (Letters[] | string)[] {
  const lines: (Letters[] | string)[] = [[]];
  const put = (run: Letters): void => {
    const last = lines.at(-1);
    if (Array.isArray(last)) last.push(run);
    else lines.push([run]);
  };
  if (isGap(inlines)) return lines;
  for (const one of inlines) {
    if (one.kind === 'break') lines.push([]);
    else if (one.kind === 'run') put({ text: one.text, marks: marksOf(one.look, base) });
    else if (one.kind === 'button')
      for (const { text, look } of one.runs) put({ text, marks: marksOf(look, base) });
    else {
      const file = pictureOf(one.src);
      if (file !== null) lines.push(file);
      else if (one.alt !== '') put({ text: one.alt, marks: one.link ? { link: one.link } : {} });
    }
  }
  return lines;
}

const plain = (parts: readonly Part[]): string =>
  blocksIn(parts, { quote: false, indent: 0, base: 14, pictureOf: () => null })
    .map((block) => (block.type === 'text' ? block.runs.map(({ text }) => text).join('') : ''))
    .join(' ');

function blocksIn(parts: readonly Part[], how: How): readonly Block[] {
  const { quote, indent } = how;
  return parts.flatMap((part): readonly Block[] => {
    switch (part.kind) {
      case 'text': {
        const align: Alignment = part.align;
        return linesOf(part.inlines, how).map((line) =>
          typeof line === 'string'
            ? { id: textBlock('body').id, type: 'file', file: line, small: false }
            : textBlock('body', line, { quote, indent, align }),
        );
      }
      case 'quote':
        return blocksIn(part.parts, { ...how, quote: true });
      case 'box':
        return blocksIn(part.parts, how);
      case 'item': {
        const [first, ...rest] = blocksIn(part.parts, how);
        const kind = part.sign === '•' ? 'bullet' : 'number';
        return first?.type === 'text'
          ? [
              { ...first, kind },
              ...rest.map((one) => (one.type === 'text' ? { ...one, indent: indent + 1 } : one)),
            ]
          : [...(first ? [first] : []), ...rest];
      }
      case 'row':
        return part.cells.every(({ parts: own }) => own.length <= 1)
          ? [tableBlock([part.cells.map(({ parts: own }) => plain(own))])]
          : part.cells.flatMap(({ parts: own }) => blocksIn(own, how));
      case 'rule':
        return [];
    }
  });
}

/** What can be written on, of a letter that another program made. */
export function blocksOf(
  html: string,
  base = 14,
  pictureOf: How['pictureOf'] = () => null,
): readonly Block[] {
  const made = blocksIn(paperOf(html).parts, { quote: false, indent: 0, base, pictureOf });
  const out: Block[] = [];
  for (const block of made) {
    const last = out.at(-1);
    // Rows of one table came one by one.
    if (
      block.type === 'table' &&
      last?.type === 'table' &&
      last.rows[0]?.length === block.rows[0]?.length
    )
      out[out.length - 1] = { ...last, rows: [...last.rows, ...block.rows] };
    else out.push(block);
  }
  return out.length > 0 ? out : [textBlock('body')];
}
