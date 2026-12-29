/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readColor, readLength, readSize, type Color, type Style } from './css.js';
import type { Element } from './parse.js';

/** How letters look. What is null is as in the window. */
export interface Look {
  readonly size: number;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly strike: boolean;
  readonly mono: boolean;
  readonly serif: boolean;
  readonly color: Color | null;
  readonly behind: Color | null;
  readonly link: string | null;
}
export interface Run {
  readonly kind: 'run';
  readonly text: string;
  readonly look: Look;
}
export interface Picture {
  readonly kind: 'picture';
  readonly src: string;
  readonly alt: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly link: string | null;
}
export interface Button {
  readonly kind: 'button';
  readonly runs: readonly Run[];
  readonly link: string | null;
  readonly frame: Frame;
}
export type Inline = Run | Picture | Button | { readonly kind: 'break' };

export type Align = 'left' | 'center' | 'right';
export interface Edge {
  readonly width: number;
  readonly color: Color | null;
}
/** What is around the parts of a box. Sides are top, right, bottom and left. */
export interface Frame {
  readonly behind: Color | null;
  readonly padding: readonly [number, number, number, number];
  readonly round: number;
  readonly edges: readonly [Edge | null, Edge | null, Edge | null, Edge | null];
  /** In pixels, or a share of what it is in. */
  readonly width: number | `${number}%` | null;
  readonly most: number | null;
}

export type Part =
  | {
      readonly kind: 'text';
      readonly inlines: readonly Inline[];
      readonly align: Align;
      readonly space: readonly [above: number, below: number];
      readonly line: number;
      readonly pre: boolean;
    }
  | { readonly kind: 'rule'; readonly color: Color | null }
  | {
      readonly kind: 'box';
      readonly frame: Frame;
      readonly parts: readonly Part[];
      readonly align: Align;
      readonly space: readonly [above: number, below: number];
    }
  | { readonly kind: 'row'; readonly cells: readonly Cell[] }
  | { readonly kind: 'item'; readonly sign: string; readonly parts: readonly Part[] }
  | { readonly kind: 'quote'; readonly parts: readonly Part[] };
export interface Cell {
  readonly frame: Frame;
  readonly parts: readonly Part[];
  readonly align: Align;
  readonly upright: 'start' | 'center' | 'end';
}

export interface Paper {
  readonly parts: readonly Part[];
  /** The message brings its own colours, and is to be read on white. */
  readonly own: boolean;
  readonly behind: Color | null;
  /** Pictures that lie elsewhere: who sends them learns when they are loaded. */
  readonly remote: readonly string[];
  /** Pictures that nobody can see, which are there only to tell that it was read. */
  readonly trackers: number;
}

export const PLAIN_LOOK: Look = {
  size: 14,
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
export const NO_FRAME: Frame = {
  behind: null,
  padding: [0, 0, 0, 0],
  round: 0,
  edges: [null, null, null, null],
  width: null,
  most: null,
};

export const LINKS = /^(?:https?|mailto|tel):/i;
export const safeLink = (url: string | undefined): string | null => {
  const link = url?.trim() ?? '';
  return LINKS.test(link) ? link : null;
};

export const SKIPPED = new Set(
  'head style script title meta link noscript template svg object'.split(' '),
);
export const HEADINGS: Readonly<Record<string, number>> = {
  h1: 2,
  h2: 1.5,
  h3: 1.17,
  h4: 1,
  h5: 0.83,
  h6: 0.7,
};
export const BLOCKS = new Set(
  'address article aside blockquote body center dd div dl dt fieldset figure figcaption footer form h1 h2 h3 h4 h5 h6 header hr html li main nav ol p pre section table ul'.split(
    ' ',
  ),
);

export const sides = (style: Style, key: string, em: number): [number, number, number, number] => {
  const side = (name: string): number =>
    Math.max(0, Math.min(200, readLength(style[`${key}-${name}`], em) ?? 0));
  return [side('top'), side('right'), side('bottom'), side('left')];
};

export function edgeOf(value: string | undefined): Edge | null {
  if (value === undefined || /\bnone\b|\bhidden\b/.test(value)) return null;
  const width = readLength(value.match(/(?:^|\s)[\d.]+(?:px|pt)?(?=\s|$)/)?.[0]);
  if (width === null || width <= 0) return null;
  const color = value
    .split(/\s+(?![^(]*\))/)
    .map((one) => (/^[\d.]/.test(one) ? null : readColor(one)));
  return { width: Math.min(12, width), color: color.find((one) => one !== null) ?? null };
}

export const widthOf = (value: string | undefined): Frame['width'] => {
  const share = /^\s*([\d.]+)%/.exec(value ?? '')?.[1];
  if (share !== undefined) return `${Math.min(100, Number(share))}%`;
  const width = readLength(value);
  return width === null || width <= 0 ? null : width;
};

export function frameOf(style: Style, attributes: Element['attributes'], em: number): Frame {
  const behind = readColor(style['background-color'] ?? attributes.bgcolor);
  return {
    behind: behind && behind.a > 0 ? behind : null,
    padding: sides(style, 'padding', em),
    round: Math.min(60, readLength(style['border-radius'], em) ?? 0),
    edges: [
      edgeOf(style['border-top']),
      edgeOf(style['border-right']),
      edgeOf(style['border-bottom']),
      edgeOf(style['border-left']),
    ],
    width: widthOf(style.width ?? attributes.width),
    most: readLength(style['max-width'], em),
  };
}
export const isBare = ({ behind, padding, round, edges, width, most }: Frame): boolean =>
  behind === null &&
  round === 0 &&
  width === null &&
  most === null &&
  padding.every((side) => side === 0) &&
  edges.every((edge) => edge === null);

export function alignOf(style: Style, { align }: Element['attributes'], before: Align): Align {
  const value = (style['text-align'] ?? align)?.toLowerCase();
  if (value === 'center' || value === 'middle') return 'center';
  if (value === 'right' || value === 'end') return 'right';
  return value === 'left' || value === 'start' || value === 'justify' ? 'left' : before;
}

/** Text that is there for lists of messages and not for the eyes. */
export function isHidden(
  style: Style,
  { hidden, width, height }: Element['attributes'],
  tag: string,
): boolean {
  if (hidden !== undefined || style.display === 'none' || style.visibility === 'hidden')
    return true;
  if (style['mso-hide'] === 'all' || style.opacity === '0') return true;
  if (tag === 'img') return width === '1' || height === '1';
  const small = readLength(style['max-height']) === 0 || readLength(style.height) === 0;
  return small && style.overflow === 'hidden';
}

export interface Around {
  readonly look: Look;
  readonly align: Align;
  readonly line: number;
  readonly pre: boolean;
  readonly above: readonly Element[];
}

export function lookOf(
  tag: string,
  style: Style,
  attributes: Element['attributes'],
  before: Look,
): Look {
  const weight = style['font-weight'];
  const decoration = style['text-decoration'] ?? style['text-decoration-line'];
  const family = (style['font-family'] ?? attributes.face)?.toLowerCase();
  const heading = HEADINGS[tag];
  const fontSize =
    tag === 'font' ? [10, 13, 16, 18, 24, 32, 48][Number(attributes.size) - 1] : undefined;
  const size =
    readSize(style['font-size'], before.size) ??
    fontSize ??
    (heading === undefined ? before.size : PLAIN_LOOK.size * heading) *
      (tag === 'small' || tag === 'sub' || tag === 'sup' ? 0.8 : tag === 'big' ? 1.2 : 1);
  const link = tag === 'a' ? safeLink(attributes.href) : before.link;
  const behind = readColor(style['background-color']);
  return {
    size: Math.max(7, Math.min(72, size)),
    bold:
      weight === undefined
        ? before.bold || heading !== undefined || tag === 'b' || tag === 'strong' || tag === 'th'
        : weight === 'bold' || weight === 'bolder' || Number(weight) >= 600,
    italic:
      style['font-style'] === undefined
        ? before.italic || ['i', 'em', 'cite', 'address', 'dfn', 'var'].includes(tag)
        : /italic|oblique/.test(style['font-style']),
    underline:
      decoration === undefined
        ? before.underline || tag === 'u' || tag === 'ins' || (tag === 'a' && link !== null)
        : decoration.includes('underline'),
    strike:
      before.strike ||
      ['s', 'strike', 'del'].includes(tag) ||
      (decoration?.includes('line-through') ?? false),
    mono:
      ['pre', 'code', 'kbd', 'samp', 'tt'].includes(tag) ||
      (family === undefined ? before.mono : /mono|courier|consolas|menlo/.test(family)),
    serif:
      family === undefined
        ? before.serif
        : /georgia|times|garamond|(?<!sans-)serif/.test(family) && !family.includes('sans'),
    color:
      readColor(style.color ?? (tag === 'font' ? attributes.color : undefined)) ?? before.color,
    behind:
      BLOCKS.has(tag) || tag === 'td'
        ? before.behind
        : behind && behind.a > 0
          ? behind
          : before.behind,
    link,
  };
}

export const lineOf = (value: string | undefined, em: number): number | null => {
  const text = value?.trim() ?? '';
  const share = /^[\d.]+$/.test(text)
    ? Number(text)
    : text.endsWith('%')
      ? Number.parseFloat(text) / 100
      : (readLength(text, em) ?? 0) / em;
  return share >= 0.9 && share <= 3 ? share : null;
};

/** Gives the first and the last part the space of what they are in, where it is wider. */
export function spaced(
  parts: readonly Part[],
  [above, below]: readonly [number, number],
): readonly Part[] {
  return parts.map((part, at) => {
    if (part.kind !== 'text' && part.kind !== 'box') return part;
    const [top, bottom] = part.space;
    return {
      ...part,
      space: [
        at === 0 ? Math.max(top, above) : top,
        at === parts.length - 1 ? Math.max(bottom, below) : bottom,
      ] as const,
    };
  });
}

/** An empty line, which is written as a paragraph with nothing but a break. */
export const isGap = (line: readonly Inline[]): boolean =>
  line.length === 1 && line[0]?.kind === 'break';

export function trimmed(line: readonly Inline[]): readonly Inline[] {
  const out: Inline[] = [];
  for (const one of line) {
    if (one.kind !== 'run') {
      out.push(one);
      continue;
    }
    const last = out.at(-1);
    const open =
      last === undefined ||
      last.kind === 'break' ||
      (last.kind === 'run' && last.text.endsWith(' '));
    const text = open ? one.text.replace(/^ +/, '') : one.text;
    if (text !== '') out.push({ ...one, text });
  }
  // One break at the end of a paragraph only ends it.
  if (out.length > 1 && out.at(-1)?.kind === 'break') out.pop();
  const last = out.at(-1);
  if (last?.kind === 'run') {
    const text = last.text.replace(/ +$/, '');
    if (text === '') out.pop();
    else out[out.length - 1] = { ...last, text };
  }
  return out;
}

export const ADDRESS =
  /\b(?:https?:\/\/|www\.)[^\s<>"'()]+(?:\([^\s<>"'()]*\)[^\s<>"'()]*)*(?<![.,;:!?])|\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;

/** Letters, with the addresses in them made links. */
export function linked(text: string, look: Look): readonly Run[] {
  if (look.link !== null) return [{ kind: 'run', text, look }];
  const out: Run[] = [];
  let at = 0;
  for (const found of text.matchAll(ADDRESS)) {
    if (found.index > at) out.push({ kind: 'run', text: text.slice(at, found.index), look });
    const [address] = found;
    const link = address.includes('://')
      ? address
      : address.toLowerCase().startsWith('www.')
        ? `https://${address}`
        : `mailto:${address}`;
    out.push({ kind: 'run', text: address, look: { ...look, link, underline: true } });
    at = found.index + address.length;
  }
  if (at < text.length) out.push({ kind: 'run', text: text.slice(at), look });
  return out;
}
