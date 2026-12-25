/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const NAMED: Readonly<Record<string, number>> = {
  pi: Math.PI,
  π: Math.PI,
  e: Math.E,
  tau: Math.PI * 2,
};
const radians = (degrees: number): number => (degrees * Math.PI) / 180;
/** Of angles in degrees, as people write them. */
const FUNCTIONS: Readonly<Record<string, (value: number) => number>> = {
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  sin: (value) => Math.sin(radians(value)),
  cos: (value) => Math.cos(radians(value)),
  tan: (value) => Math.tan(radians(value)),
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
};

type Token =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'word' | 'sign'; readonly text: string };

const PARTS = [
  ['whole', /0x[\da-f]+(?![\da-z])|0b[01]+(?![\da-z])|0o[0-7]+(?![\da-z])/y],
  ['number', /(?:\d{1,3}(?:[ _]\d{3})+(?!\d)|\d+)?(?:[.,]\d+)?(?:(?<=\d)e[+-]?\d+)?/y],
  ['word', /\p{L}+/uy],
  ['sign', /[-+*/^%()√]/y],
] as const;

function read(text: string): readonly Token[] | null {
  const source = text
    .toLocaleLowerCase()
    .replaceAll(/[×·✕]/g, '*')
    .replaceAll('÷', '/')
    .replaceAll(/[−–]/g, '-')
    .replaceAll('**', '^')
    .trim();
  const tokens: Token[] = [];
  for (let at = 0; at < source.length;) {
    if (source[at] === ' ') {
      at += 1;
      continue;
    }
    let found = '';
    for (const [kind, pattern] of PARTS) {
      pattern.lastIndex = at;
      found = pattern.exec(source)?.[0] ?? '';
      if (found === '') continue;
      const number = found.replaceAll(/[ _]/g, '').replace(',', '.');
      if (kind === 'whole' || kind === 'number')
        tokens.push({ kind: 'number', value: Number(number) });
      else tokens.push({ kind, text: found });
      break;
    }
    if (found === '') return null;
    at += found.length;
  }
  return tokens;
}

interface Value {
  readonly value: number;
  /** It was written as a part of a hundred: `12%`. */
  readonly percent?: boolean;
}

class NoSum extends Error {}

/** Reads the parts from left to right: sums of products of powers. */
class Reader {
  private at = 0;
  /** A number alone is no question. */
  asked = false;

  constructor(private readonly tokens: readonly Token[]) {}

  whole(): number {
    const { value, percent } = this.sum();
    if (this.at < this.tokens.length) throw new NoSum();
    return percent ? value / 100 : value;
  }

  private sign(...texts: readonly string[]): string | null {
    const token = this.tokens[this.at];
    if (!token || token.kind === 'number' || !texts.includes(token.text)) return null;
    this.at += 1;
    return token.text;
  }

  private sum(): Value {
    let left = this.product();
    for (let sign = this.sign('+', '-'); sign; sign = this.sign('+', '-')) {
      const right = this.product();
      this.asked = true;
      const base = plain(left);
      // `200 + 12%` adds a part of what is there.
      const by = right.percent ? (base * right.value) / 100 : right.value;
      left = { value: sign === '+' ? base + by : base - by };
    }
    return left;
  }

  private product(): Value {
    let left = this.unary();
    for (;;) {
      const sign = this.sign('*', '/', 'mod', 'of', 'от', 'від');
      if (!sign) return left;
      const right = plain(this.unary());
      this.asked = true;
      const base = plain(left);
      const made = sign === '/' ? base / right : sign === 'mod' ? base % right : base * right;
      left = { value: made };
    }
  }

  private unary(): Value {
    if (this.sign('-')) {
      const { value, percent } = this.unary();
      return { value: -value, ...(percent ? { percent } : {}) };
    }
    if (this.sign('+')) return this.unary();
    if (this.sign('√')) {
      this.asked = true;
      return { value: Math.sqrt(plain(this.unary())) };
    }
    return this.power();
  }

  private power(): Value {
    const base = this.atom();
    if (this.sign('^')) {
      this.asked = true;
      return { value: plain(base) ** plain(this.unary()) };
    }
    if (this.sign('%')) {
      // `7 % 3` is what is left, and `7%` a part.
      const next = this.tokens[this.at];
      if (next?.kind === 'number') {
        this.asked = true;
        return { value: base.value % plain(this.unary()) };
      }
      return { value: base.value, percent: true };
    }
    return base;
  }

  private atom(): Value {
    if (this.sign('(')) {
      const inside = this.sum();
      if (!this.sign(')') && this.at < this.tokens.length) throw new NoSum();
      return inside;
    }
    const token = this.tokens[this.at];
    this.at += 1;
    if (token?.kind === 'number') return { value: token.value };
    if (token?.kind !== 'word') throw new NoSum();
    const named = NAMED[token.text];
    if (named !== undefined) {
      this.asked ||= token.text !== 'e';
      return { value: named };
    }
    const make = FUNCTIONS[token.text];
    if (!make) throw new NoSum();
    this.asked = true;
    return { value: make(plain(this.unary())) };
  }
}

const plain = ({ value, percent }: Value): number => (percent ? value / 100 : value);

/** What a sum gives; null where the text is none. */
export function sumOf(text: string): number | null {
  if (text.length > 200) return null;
  const tokens = read(text);
  if (!tokens || tokens.length < 2) return null;
  const reader = new Reader(tokens);
  try {
    const value = reader.whole();
    return reader.asked && Number.isFinite(value) ? value : null;
  } catch (error) {
    if (error instanceof NoSum) return null;
    throw error;
  }
}

/** Without the dust that halves of binary numbers leave: 0.1 + 0.2 is 0.3. */
export const tidy = (value: number, digits = 12): number => Number(value.toPrecision(digits));

export function writeNumber(value: number, digits?: number): string {
  const tidied = tidy(value, digits);
  const size = Math.abs(tidied);
  if (size !== 0 && (size >= 1e15 || size < 1e-6)) return tidied.toExponential().replace('+', '');
  const [whole = '', part] = String(tidied).split('.');
  // A thin space between thousands reads the same in every language.
  const parts = whole.replaceAll(/\B(?=(\d{3})+$)/g, ' ');
  return part === undefined ? parts : `${parts}.${part}`;
}

const BASES: Readonly<Record<string, readonly [base: number, prefix: string]>> = {
  bin: [2, '0b'],
  binary: [2, '0b'],
  oct: [8, '0o'],
  octal: [8, '0o'],
  dec: [10, ''],
  decimal: [10, ''],
  hex: [16, '0x'],
};

/** `0xff to dec`, `42 in bin`. */
export function baseOf(text: string): string | null {
  const found = /^(-?)(0x[\da-f]+|0b[01]+|0o[0-7]+|\d+)\s+(?:to|in|as|в|у)\s+(\w+)$/i.exec(
    text.trim(),
  );
  const [base, prefix] = BASES[found?.[3]?.toLowerCase() ?? ''] ?? [];
  if (!found?.[2] || base === undefined) return null;
  return `${found[1]}${prefix}${BigInt(found[2]).toString(base)}`;
}
