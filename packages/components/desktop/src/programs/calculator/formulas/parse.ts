/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { factorial } from '../model/functions.js';
import { phrase, type Phrase } from '../../../locale/phrase.js';

/** A formula as a tree. */
export type Node =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'call'; readonly name: string; readonly given: readonly Node[] }
  | {
      readonly kind: 'between';
      readonly sign: '+' | '-' | '*' | '/' | '^' | 'mod';
      readonly left: Node;
      readonly right: Node;
    }
  | { readonly kind: 'after'; readonly sign: '!' | '%' | '°'; readonly of: Node }
  | { readonly kind: 'minus'; readonly of: Node };

export const CONSTANTS: Readonly<Record<string, number>> = {
  pi: Math.PI,
  π: Math.PI,
  tau: 2 * Math.PI,
  e: Math.E,
};

const least = (values: readonly number[]): number => Math.min(...values);
const most = (values: readonly number[]): number => Math.max(...values);

/** Each with how many numbers it takes at least and at most. Angles are in radians. */
export const FUNCTIONS: Readonly<
  Record<string, readonly [least: number, most: number, work: (given: readonly number[]) => number]>
> = Object.fromEntries(
  [
    ...(
      [
        'sin',
        'cos',
        'tan',
        'asin',
        'acos',
        'atan',
        'sinh',
        'cosh',
        'tanh',
        'exp',
        'sqrt',
        'cbrt',
        'abs',
        'sign',
        'floor',
        'ceil',
        'log2',
      ] as const
    ).map((name) => [name, 1, 1, ([x = NaN]: readonly number[]) => Math[name](x)] as const),
    ['ln', 1, 1, ([x = NaN]: readonly number[]) => Math.log(x)] as const,
    [
      'log',
      1,
      2,
      ([x = NaN, base]: readonly number[]) =>
        base === undefined ? Math.log10(x) : Math.log(x) / Math.log(base),
    ] as const,
    ['root', 2, 2, ([x = NaN, n = NaN]: readonly number[]) => power(x, 1 / n)] as const,
    ['fact', 1, 1, ([x = NaN]: readonly number[]) => factorial(x)] as const,
    [
      'round',
      1,
      2,
      ([x = NaN, places = 0]: readonly number[]) => Math.round(x * 10 ** places) / 10 ** places,
    ] as const,
    ['min', 1, 99, least] as const,
    ['max', 1, 99, most] as const,
    [
      'average',
      1,
      99,
      (values: readonly number[]) => values.reduce((all, one) => all + one, 0) / values.length,
    ] as const,
  ].map(([name, from, to, work]) => [name, [from, to, work]]),
);

/** Also of a number below nought, where the root is an odd one. */
export function power(x: number, to: number): number {
  if (x >= 0 || Number.isInteger(to)) return x ** to;
  const odd = 1 / to;
  const whole = Math.round(odd);
  return Math.abs(odd - whole) < 1e-9 && whole % 2 !== 0 ? -((-x) ** to) : NaN;
}

/** Why a formula cannot be read, in words for the person who writes it. */
/** What is wrong with a formula, in words for the person. */
export class FormulaError extends Error {
  readonly said: Phrase;
  constructor(...[text, values]: Parameters<typeof phrase>) {
    super(text);
    this.said = phrase(text, values);
  }
}

type Piece =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'sign'; readonly sign: string };

const PIECE =
  /\s*(?:(\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([\p{L}_][\p{L}\p{Nd}_]*)|(\*\*|[-+*/^!%°()|,×÷·−√∛²³]))/uy;
const SAME: Readonly<Record<string, string>> = {
  '×': '*',
  '·': '*',
  '÷': '/',
  '−': '-',
  '**': '^',
};

function cut(text: string): readonly Piece[] {
  const pieces: Piece[] = [];
  PIECE.lastIndex = 0;
  let at = 0;
  const end = text.trimEnd().length;
  while (at < end) {
    PIECE.lastIndex = at;
    const [whole, number, name, sign] = PIECE.exec(text) ?? [];
    if (whole === undefined)
      throw new FormulaError('“{name}” is not known', { name: text.slice(at).trim()[0] ?? '' });
    at += whole.length;
    if (number !== undefined) {
      pieces.push({ kind: 'number', value: Number(number.replaceAll(',', '')) });
    } else if (name !== undefined) pieces.push({ kind: 'name', name });
    else if (sign !== undefined) pieces.push({ kind: 'sign', sign: SAME[sign] ?? sign });
  }
  return pieces;
}

const MOST_DEEP = 100;

class Parser {
  private at = 0;
  private deep = 0;

  constructor(
    private readonly pieces: readonly Piece[],
    /** The person's own names, and whether they are functions. */
    private readonly own: ReadonlyMap<string, 'number' | 'function'>,
  ) {}

  all(): Node {
    const node = this.sum();
    const left = this.pieces[this.at];
    if (left) {
      const what =
        left.kind === 'number' ? left.value : left.kind === 'name' ? left.name : left.sign;
      throw new FormulaError('“{name}” is too much here', { name: what });
    }
    return node;
  }

  private is(...signs: readonly string[]): string | undefined {
    const next = this.pieces[this.at];
    return next?.kind === 'sign' && signs.includes(next.sign) ? next.sign : undefined;
  }

  private take(...signs: readonly string[]): string | undefined {
    const sign = this.is(...signs);
    if (sign !== undefined) this.at += 1;
    return sign;
  }

  private sum(): Node {
    this.deep += 1;
    if (this.deep > MOST_DEEP) throw new FormulaError('There are too many brackets');
    let left = this.product();
    for (let sign = this.take('+', '-'); sign; sign = this.take('+', '-')) {
      left = { kind: 'between', sign: sign === '+' ? '+' : '-', left, right: this.product() };
    }
    this.deep -= 1;
    return left;
  }

  private product(): Node {
    let left = this.beside();
    for (;;) {
      const next = this.pieces[this.at];
      const mod = next?.kind === 'name' && next.name === 'mod';
      const sign = mod ? 'mod' : this.is('*', '/');
      if (sign !== '*' && sign !== '/' && sign !== 'mod') return left;
      this.at += 1;
      left = { kind: 'between', sign, left, right: this.beside() };
    }
  }

  /** `2x`, `3(4 + 5)`: a product without its sign. */
  private beside(): Node {
    let left = this.signed();
    while (this.starts()) left = { kind: 'between', sign: '*', left, right: this.raised() };
    return left;
  }

  private starts(): boolean {
    const next = this.pieces[this.at];
    if (next?.kind === 'name') return next.name !== 'mod';
    return next?.kind === 'number' || this.is('(', '√', '∛') !== undefined;
  }

  private signed(): Node {
    if (this.take('-')) return { kind: 'minus', of: this.signed() };
    this.take('+');
    return this.raised();
  }

  /** What stands over a number: `^2`, `²`. */
  private over(): Node | undefined {
    const small = this.take('²', '³');
    if (small) return { kind: 'number', value: small === '²' ? 2 : 3 };
    return this.take('^') ? this.signed() : undefined;
  }

  private raised(): Node {
    const base = this.part();
    const right = this.over();
    return right ? { kind: 'between', sign: '^', left: base, right } : base;
  }

  private part(): Node {
    let node = this.bare();
    for (let sign = this.take('!', '%', '°'); sign; sign = this.take('!', '%', '°')) {
      node = { kind: 'after', sign: sign === '!' ? '!' : sign === '%' ? '%' : '°', of: node };
    }
    return node;
  }

  private bare(): Node {
    const next = this.pieces[this.at];
    this.at += 1;
    if (!next) throw new FormulaError('Something is missing at the end');
    if (next.kind === 'number') return next;
    if (next.kind === 'name') return this.named(next.name);
    switch (next.sign) {
      case '(': {
        const node = this.sum();
        this.take(')');
        return node;
      }
      case '|': {
        const node = this.sum();
        if (!this.take('|')) throw new FormulaError('“{name}” is not closed', { name: '|' });
        return { kind: 'call', name: 'abs', given: [node] };
      }
      case '√':
        return { kind: 'call', name: 'sqrt', given: [this.raised()] };
      case '∛':
        return { kind: 'call', name: 'cbrt', given: [this.raised()] };
      default:
        throw new FormulaError('Something is missing before “{name}”', { name: next.sign });
    }
  }

  private named(name: string): Node {
    const lower = name.toLowerCase();
    const mine = this.own.get(name);
    const own = mine === 'function';
    if (own || (mine === undefined && Object.hasOwn(FUNCTIONS, lower))) {
      // `sin²(x)` is the square of the sine.
      const over = this.over();
      const call: Node = { kind: 'call', name: own ? name : lower, given: this.given() };
      return over ? { kind: 'between', sign: '^', left: call, right: over } : call;
    }
    if (mine !== undefined) return { kind: 'name', name };
    if (Object.hasOwn(CONSTANTS, lower)) return { kind: 'name', name: lower };
    // `ax` is `a` times `x`, while `rent` is a word that is not known.
    if (name.length === 2 && name.includes('x')) {
      const [left = '', right = ''] = name;
      return {
        kind: 'between',
        sign: '*',
        left: { kind: 'name', name: left },
        right: { kind: 'name', name: right },
      };
    }
    return { kind: 'name', name };
  }

  /** What a function is given. `sin 2x` has no brackets and takes the whole product. */
  private given(): readonly Node[] {
    if (!this.take('(')) return [this.beside()];
    const given = [this.sum()];
    while (this.take(',')) given.push(this.sum());
    this.take(')');
    return given;
  }
}

export const parse = (
  text: string,
  own: ReadonlyMap<string, 'number' | 'function'> = new Map(),
): Node => new Parser(cut(text), own).all();

/** The names in a formula that are no constants. */
export function namesIn(node: Node, found = new Set<string>()): ReadonlySet<string> {
  switch (node.kind) {
    case 'name':
      if (!Object.hasOwn(CONSTANTS, node.name)) found.add(node.name);
      break;
    case 'call':
      for (const one of node.given) namesIn(one, found);
      break;
    case 'between':
      namesIn(node.left, found);
      namesIn(node.right, found);
      break;
    case 'after':
    case 'minus':
      namesIn(node.of, found);
      break;
    case 'number':
      break;
  }
  return found;
}
