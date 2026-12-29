/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Element } from './parse.js';

export type Style = Readonly<Record<string, string>>;

export interface Color {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
}

const NAMED: Readonly<Record<string, string>> = {
  black: '000000',
  white: 'ffffff',
  red: 'ff0000',
  green: '008000',
  blue: '0000ff',
  yellow: 'ffff00',
  orange: 'ffa500',
  purple: '800080',
  gray: '808080',
  grey: '808080',
  silver: 'c0c0c0',
  maroon: '800000',
  navy: '000080',
  teal: '008080',
  olive: '808000',
  lime: '00ff00',
  aqua: '00ffff',
  cyan: '00ffff',
  fuchsia: 'ff00ff',
  magenta: 'ff00ff',
  pink: 'ffc0cb',
  gold: 'ffd700',
  brown: 'a52a2a',
  darkgray: 'a9a9a9',
  dimgray: '696969',
  lightgray: 'd3d3d3',
  lightgrey: 'd3d3d3',
  whitesmoke: 'f5f5f5',
  darkblue: '00008b',
  darkgreen: '006400',
  darkred: '8b0000',
  tomato: 'ff6347',
  coral: 'ff7f50',
  crimson: 'dc143c',
  indigo: '4b0082',
  steelblue: '4682b4',
  royalblue: '4169e1',
};

/** Reads `#abc`, `#aabbcc`, `rgb(1, 2, 3)`, `rgba(1 2 3 / 40%)` and names. */
export function readColor(value: string | undefined): Color | null {
  const text = value?.trim().toLowerCase() ?? '';
  if (text === '' || text === 'inherit' || text === 'currentcolor') return null;
  if (text === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const hex = NAMED[text] ?? /^#?([\da-f]{3,8})$/.exec(text)?.[1];
  if (hex !== undefined) {
    const long = hex.length < 6 ? [...hex].map((sign) => sign + sign).join('') : hex;
    if (long.length !== 6 && long.length !== 8) return null;
    const part = (at: number): number => Number.parseInt(long.slice(at, at + 2), 16);
    return { r: part(0), g: part(2), b: part(4), a: long.length === 8 ? part(6) / 255 : 1 };
  }
  const numbers = /^rgba?\(([^)]*)\)$/.exec(text)?.[1]?.match(/[\d.]+%?/g);
  if (!numbers || numbers.length < 3) return null;
  const read = (part = '1', whole = 255): number =>
    part.endsWith('%') ? (Number.parseFloat(part) / 100) * whole : Number(part);
  const [r, g, b, a] = numbers;
  return { r: read(r), g: read(g), b: read(b), a: Math.min(1, read(a, 1)) };
}

/** A length in pixels; null where it is none, or is a share of something. */
export function readLength(value: string | undefined, em = 14): number | null {
  const found = /^\s*(-?[\d.]+)\s*(px|pt|em|rem|)\s*(?:!important)?\s*$/i.exec(value ?? '');
  if (!found) return null;
  const size = Number(found[1]);
  if (!Number.isFinite(size)) return null;
  const unit = found[2]?.toLowerCase();
  if (unit === 'pt') return (size * 4) / 3;
  if (unit === 'em') return size * em;
  return unit === 'rem' ? size * 16 : size;
}

const SIZES: Readonly<Record<string, number>> = {
  'xx-small': 9,
  'x-small': 10,
  small: 13,
  medium: 16,
  large: 18,
  'x-large': 24,
  'xx-large': 32,
  smaller: 0,
  larger: 0,
};
export function readSize(value: string | undefined, em: number): number | null {
  const text = value?.trim().toLowerCase() ?? '';
  if (text === 'smaller') return em / 1.2;
  if (text === 'larger') return em * 1.2;
  if (text.endsWith('%')) return (em * Number.parseFloat(text)) / 100 || null;
  return SIZES[text] ?? readLength(text, em);
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** Reads `color: red; padding: 4px 8px`, with the short ways of writing sides taken apart. */
export function readStyle(source: string): Style {
  const out: Record<string, string> = {};
  for (const part of source.split(/;(?![^(]*\))/)) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const key = part.slice(0, colon).trim().toLowerCase();
    const value = part
      .slice(colon + 1)
      .replace(/!important/i, '')
      .trim();
    if (key === '' || value === '') continue;
    if (key === 'padding' || key === 'margin') {
      const [top = '0', right = top, bottom = top, left = right] = value.split(/\s+/);
      [top, right, bottom, left].forEach((side, at) => (out[`${key}-${SIDES[at] ?? ''}`] = side));
    } else if (key === 'background') {
      const color = value.split(/\s+(?![^(]*\))/).find((one) => readColor(one) !== null);
      if (color !== undefined) out['background-color'] = color;
    } else if (key === 'border') for (const side of SIDES) out[`border-${side}`] = value;
    else if (key === 'font') {
      const [, size, family] = /([\d.]+(?:px|pt|em|%))(?:\/\S+)?\s+(.+)$/.exec(value) ?? [];
      if (size !== undefined) out['font-size'] = size;
      if (family !== undefined) out['font-family'] = family;
      if (/\bbold\b|\b[6-9]00\b/.test(value)) out['font-weight'] = 'bold';
      if (/\bitalic\b/.test(value)) out['font-style'] = 'italic';
    } else out[key] = value;
  }
  return out;
}

interface Selector {
  readonly tag: string;
  readonly id: string;
  readonly classes: readonly string[];
}
interface Rule {
  readonly path: readonly Selector[];
  readonly weight: number;
  readonly style: Style;
}
export type Sheet = readonly Rule[];

const SELECTOR = /^([a-z][\w-]*|\*)?((?:[.#][\w-]+)*)$/i;

/** Reads the rules that a message can have. What asks about the screen or the mouse is left out. */
export function readSheet(source: string): Sheet {
  const text = source.replaceAll(/\/\*[\s\S]*?\*\//g, '').replaceAll(/<!--|-->/g, '');
  const out: Rule[] = [];
  let at = 0;
  while (at < text.length && out.length < 2000) {
    const open = text.indexOf('{', at);
    if (open < 0) break;
    const head = text.slice(at, open).trim();
    let deep = 1;
    let end = open + 1;
    for (; end < text.length && deep > 0; end += 1) {
      if (text[end] === '{') deep += 1;
      if (text[end] === '}') deep -= 1;
    }
    at = end;
    if (head.startsWith('@') || head.includes(';')) continue;
    const style = readStyle(text.slice(open + 1, end - 1));
    for (const one of head.split(',')) {
      const parts = one.trim().split(/\s*>\s*|\s+/);
      const path = parts.map((part): Selector | null => {
        const found = SELECTOR.exec(part);
        if (!found || part === '') return null;
        const names = found[2]?.match(/[.#][\w-]+/g) ?? [];
        return {
          tag: found[1]?.toLowerCase().replace('*', '') ?? '',
          id: names.find((name) => name.startsWith('#'))?.slice(1) ?? '',
          classes: names.filter((name) => name.startsWith('.')).map((name) => name.slice(1)),
        };
      });
      const known = path.filter((part) => part !== null);
      if (known.length !== path.length) continue;
      const weight = known.reduce(
        (sum, { id, classes, tag }) =>
          sum + (id === '' ? 0 : 10_000) + classes.length * 100 + (tag === '' ? 0 : 1),
        0,
      );
      out.push({ path: known, weight, style });
    }
  }
  return out.toSorted((a, b) => a.weight - b.weight);
}

const fits = ({ tag, attributes }: Element, one: Selector): boolean => {
  if (one.tag !== '' && one.tag !== tag) return false;
  if (one.id !== '' && attributes.id !== one.id) return false;
  if (one.classes.length === 0) return true;
  const own = attributes.class?.split(/\s+/) ?? [];
  return one.classes.every((name) => own.includes(name));
};

/** All that is said about how an element looks. `above` are those it is in, the outer first. */
export function styleOf(sheet: Sheet, element: Element, above: readonly Element[]): Style {
  let style: Style = {};
  for (const rule of sheet) {
    const last = rule.path.at(-1);
    if (!last || !fits(element, last)) continue;
    let at = above.length - 1;
    const inside = rule.path
      .slice(0, -1)
      .toReversed()
      .every((part) => {
        while (at >= 0 && !fits(above[at]!, part)) at -= 1;
        at -= 1;
        return at >= -1;
      });
    if (inside) style = { ...style, ...rule.style };
  }
  const own = element.attributes.style;
  return own === undefined ? style : { ...style, ...readStyle(own) };
}
