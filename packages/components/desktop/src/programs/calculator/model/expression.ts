/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  AFTER,
  BETWEEN,
  FUNCTIONS,
  type AfterName,
  type BetweenName,
  type FunctionName,
} from './functions.js';
import { showNumber, showTyped, type NumberStyle } from './numbers.js';

export type Token =
  /** A number as it is typed. */
  | { readonly kind: 'typed'; readonly text: string }
  /** A number that is ready: a result, a constant, or one from the memory. */
  | { readonly kind: 'value'; readonly value: number; readonly name?: string }
  | { readonly kind: 'between'; readonly name: BetweenName }
  | { readonly kind: 'open'; readonly name?: FunctionName }
  | { readonly kind: 'close' }
  | { readonly kind: 'after'; readonly name: AfterName }
  | { readonly kind: 'minus' };

export type Tokens = readonly Token[];

interface Part {
  readonly value: number;
  /** It is a bare percentage: `100 + 15%` takes it of what is before the sign. */
  readonly share: boolean;
}

const startsPart = (token: Token | undefined): boolean =>
  token !== undefined && ['typed', 'value', 'open', 'minus'].includes(token.kind);

class Reader {
  private at = 0;

  constructor(
    private readonly tokens: Tokens,
    private readonly rad: boolean,
  ) {}

  /** Null where something is missing or left over. */
  all(): number | null {
    const part = this.sum(0);
    return part && this.at === this.tokens.length ? part.value : null;
  }

  private sum(least: number): Part | null {
    let left = this.part();
    while (left) {
      const next = this.tokens[this.at];
      // Two numbers side by side are multiplied: `2π`, `3(4 + 5)`.
      const name = next?.kind === 'between' ? next.name : startsPart(next) ? '×' : undefined;
      if (name === undefined) return left;
      const { rank, work } = BETWEEN[name];
      if (rank < least) return left;
      if (next?.kind === 'between') this.at += 1;
      // `2^3^2` begins at its end, all others at their beginning.
      const right = this.sum(name === '^' ? rank : rank + 1);
      if (!right) return null;
      const taken = rank === 1 && right.share ? left.value * right.value : right.value;
      left = { value: work(left.value, taken), share: false };
    }
    return null;
  }

  private part(): Part | null {
    const token = this.tokens[this.at];
    this.at += 1;
    if (token?.kind === 'minus') {
      const part = this.part();
      return part && { ...part, value: -part.value };
    }
    let value: number | undefined;
    if (token?.kind === 'typed') value = Number(token.text);
    else if (token?.kind === 'value') ({ value } = token);
    else if (token?.kind === 'open') {
      value = this.sum(0)?.value;
      // Brackets that are still open end with the line.
      if (this.at < this.tokens.length) {
        if (this.tokens[this.at]?.kind !== 'close') return null;
        this.at += 1;
      }
      if (value !== undefined && token.name) value = FUNCTIONS[token.name](value, this.rad);
    }
    if (value === undefined) return null;
    let share = false;
    for (;;) {
      const next = this.tokens[this.at];
      if (next?.kind !== 'after') return { value, share };
      value = AFTER[next.name](value);
      share = next.name === '%';
      this.at += 1;
    }
  }
}

/** Without the signs and brackets at the end that wait for a number. */
export function finished(tokens: Tokens): Tokens {
  const last = tokens.findLastIndex(({ kind }) => !['between', 'open', 'minus'].includes(kind));
  return tokens.slice(0, last + 1);
}

/** Null where there is nothing to count; not finite where there is no such number. */
export const evaluate = (tokens: Tokens, rad: boolean): number | null =>
  new Reader(finished(tokens), rad).all();

/** Where the last number begins, with its brackets and what stands after it; -1 after a sign. */
export function lastPart(tokens: Tokens): number {
  let at = tokens.length - 1;
  while (tokens[at]?.kind === 'after') at -= 1;
  const end = tokens[at];
  if (end?.kind === 'close') {
    let depth = 0;
    for (; at >= 0; at -= 1) {
      if (tokens[at]?.kind === 'close') depth += 1;
      if (tokens[at]?.kind === 'open') depth -= 1;
      if (depth === 0) break;
    }
  } else if (end?.kind !== 'typed' && end?.kind !== 'value') return -1;
  while (tokens[at - 1]?.kind === 'minus') at -= 1;
  return at;
}

/** How many brackets wait to be closed. */
export const depthOf = (tokens: Tokens): number =>
  tokens.reduce((depth, { kind }) => depth + (kind === 'open' ? 1 : kind === 'close' ? -1 : 0), 0);

const RAISED: Readonly<Record<string, string>> = Object.fromEntries(
  [...'0123456789−'].map((sign, index) => [sign, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁻'][index] ?? sign]),
);
const WIDE = new Set<BetweenName>(['+', '−', '×', '÷', 'ʸ√', 'logᵧ', 'ʸˣ']);

/** The line as a person writes it. */
export function showTokens(tokens: Tokens, style: NumberStyle): string {
  let raised = false;
  return tokens
    .map((token) => {
      const up = raised;
      raised = false;
      switch (token.kind) {
        case 'typed':
        case 'value': {
          const text =
            token.kind === 'typed'
              ? showTyped(token.text, style)
              : (token.name ?? showNumber(token.value, style));
          if (!up) return text;
          return /^[\d−]+$/.test(text) ? [...text].map((one) => RAISED[one]).join('') : `^${text}`;
        }
        case 'between':
          raised = token.name === '^';
          return raised ? '' : WIDE.has(token.name) ? ` ${token.name} ` : token.name;
        case 'open':
          return `${up ? '^' : ''}${token.name ?? ''}(`;
        case 'close':
          return ')';
        case 'after':
          return token.name;
        case 'minus':
          raised = up;
          return up ? '⁻' : '−';
      }
    })
    .join('')
    .concat(raised ? '^' : '')
    .trim();
}
