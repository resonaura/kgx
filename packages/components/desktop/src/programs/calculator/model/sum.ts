/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { depthOf, evaluate, lastPart, type Token, type Tokens } from './expression.js';
import { isAfter, isBetween, isFunction } from './functions.js';

/** A line that a person counts with. */
export interface Sum {
  readonly tokens: Tokens;
  /** What `=` has counted; the line is its result then. */
  readonly counted: Tokens | null;
  /** The last sign with what followed it: `=` alone does that again. */
  readonly again: Tokens | null;
}

export const NO_SUM: Sum = { tokens: [], counted: null, again: null };

const typed = (text: string): Token => ({ kind: 'typed', text });
export const ready = (value: number, name?: string): Token => ({
  kind: 'value',
  value,
  ...(name === undefined ? {} : { name }),
});
const LONGEST = 16;

/** The powers whose base is given, by the key. */
const BASES: Readonly<Record<string, Token>> = {
  eˣ: ready(Math.E, 'e'),
  '10ˣ': typed('10'),
  '2ˣ': typed('2'),
};
export const CONSTANTS: Readonly<Record<string, number>> = { π: Math.PI, e: Math.E };

const wrapped = (tokens: Tokens, at: number, open: Token): Tokens => [
  ...tokens.slice(0, at),
  open,
  ...tokens.slice(at),
  { kind: 'close' },
];

function figure({ tokens, counted, again }: Sum, key: string): Sum {
  const last = tokens.at(-1);
  if (counted !== null || last?.kind === 'value') {
    // A new number takes the place of the one that is there.
    const before = counted === null ? tokens.slice(0, -1) : [];
    return { tokens: [...before, typed(key === '.' ? '0.' : key)], counted: null, again };
  }
  if (last?.kind !== 'typed') {
    return { tokens: [...tokens, typed(key === '.' ? '0.' : key)], counted: null, again };
  }
  const { text } = last;
  if (key === '.' && /[.e]/.test(text)) return { tokens, counted, again };
  if (text.replace(/\D/g, '').length >= LONGEST) return { tokens, counted, again };
  const next = text === '0' && key !== '.' ? key : text + key;
  return { tokens: [...tokens.slice(0, -1), typed(next)], counted: null, again };
}

/** The end of a line from its last sign on that is in no brackets. */
function lastStep(tokens: Tokens): Tokens | null {
  let depth = 0;
  for (let at = tokens.length - 1; at > 0; at -= 1) {
    const token = tokens[at];
    if (token?.kind === 'close') depth += 1;
    if (token?.kind === 'open') depth -= 1;
    if (token?.kind === 'between' && depth === 0) return tokens.slice(at);
  }
  return null;
}

function count(sum: Sum, rad: boolean): Sum {
  const step = lastStep(sum.tokens);
  // Without a sign of its own the line takes the one from before.
  const line = step === null && sum.again ? [...sum.tokens, ...sum.again] : sum.tokens;
  const open = depthOf(line);
  const whole = [...line, ...Array.from({ length: open }, (): Token => ({ kind: 'close' }))];
  const value = evaluate(whole, rad);
  if (value === null) return sum;
  return { tokens: [ready(value)], counted: whole, again: step ?? sum.again };
}

/** The key that takes back the last thing, whatever it is. */
export function takeBack(sum: Sum): Sum {
  if (sum.counted !== null) return NO_SUM;
  const last = sum.tokens.at(-1);
  const before = sum.tokens.slice(0, -1);
  if (last?.kind === 'typed' && last.text.length > 1) {
    return { ...sum, tokens: [...before, typed(last.text.slice(0, -1))] };
  }
  return { ...sum, tokens: before };
}

/** Only the number that was typed last. */
export function clearLast(sum: Sum): Sum {
  if (sum.counted !== null) return NO_SUM;
  const at = lastPart(sum.tokens);
  return at < 0 ? takeBack(sum) : { ...sum, tokens: sum.tokens.slice(0, at) };
}

function turnSign(sum: Sum): Sum {
  const { tokens } = sum;
  const last = tokens.at(-1);
  if (last?.kind === 'typed' && last.text.includes('e')) {
    const text = last.text.includes('e-')
      ? last.text.replace('e-', 'e')
      : last.text.replace('e', 'e-');
    return { ...sum, tokens: [...tokens.slice(0, -1), typed(text)] };
  }
  const at = lastPart(tokens);
  if (at < 0) {
    return last?.kind === 'minus'
      ? { ...sum, tokens: tokens.slice(0, -1) }
      : { ...sum, tokens: [...tokens, { kind: 'minus' }] };
  }
  const first = tokens[at];
  const next: Tokens =
    first?.kind === 'minus'
      ? [...tokens.slice(0, at), ...tokens.slice(at + 1)]
      : [...tokens.slice(0, at), { kind: 'minus' }, ...tokens.slice(at)];
  return { ...sum, tokens: next, counted: null };
}

/** The line after a key. A key that means nothing here leaves the same line. */
export function pressKey(sum: Sum, key: string, rad = false): Sum {
  const { tokens } = sum;
  if (/^[0-9.]$/.test(key)) return figure(sum, key);
  if (key === 'AC') return NO_SUM;
  if (key === 'C') return clearLast(sum);
  if (key === '⌫') return takeBack(sum);
  if (key === '=') return count(sum, rad);
  if (key === '±') return turnSign(sum);
  const at = lastPart(tokens);
  const last = tokens.at(-1);
  const go = (next: Tokens): Sum => ({ tokens: next, counted: null, again: null });
  if (key === 'EE') {
    if (last?.kind !== 'typed' || last.text.includes('e')) return sum;
    return { ...sum, tokens: [...tokens.slice(0, -1), typed(`${last.text.replace(/\.$/, '')}e`)] };
  }
  if (key === '−' && last?.kind === 'typed' && last.text.endsWith('e')) return turnSign(sum);
  if (key === '−' && last?.kind === 'open') return turnSign(sum);
  if (key === '(') return go([...(sum.counted ? [] : tokens), { kind: 'open' }]);
  if (key === ')') return at >= 0 && depthOf(tokens) > 0 ? go([...tokens, { kind: 'close' }]) : sum;
  if (key === 'Rand') return put(sum, ready(Math.random()));
  const constant = CONSTANTS[key];
  if (constant !== undefined) return put(sum, ready(constant, key));
  const base = BASES[key];
  if (base) {
    const start = at < 0 ? tokens.length : at;
    const power: Token = { kind: 'between', name: '^' };
    return go([...tokens.slice(0, start), base, power, ...tokens.slice(start)]);
  }
  if (isFunction(key)) {
    const open: Token = { kind: 'open', name: key };
    return go(at < 0 ? [...tokens, open] : wrapped(tokens, at, open));
  }
  if (isAfter(key)) {
    if (at < 0) return sum;
    const minus = tokens[at]?.kind === 'minus' && key !== '%';
    return go([
      ...(minus ? wrapped(tokens, at, { kind: 'open' }) : tokens),
      { kind: 'after', name: key },
    ]);
  }
  if (!isBetween(key)) return sum;
  const sign: Token = { kind: 'between', name: key };
  if (tokens.length === 0) return go([typed('0'), sign]);
  if (at >= 0) {
    const bare = tokens[at]?.kind === 'minus' && key === '^';
    return go([...(bare ? wrapped(tokens, at, { kind: 'open' }) : tokens), sign]);
  }
  // Another sign takes the place of the last one.
  return last?.kind === 'between' ? go([...tokens.slice(0, -1), sign]) : sum;
}

/** Puts a number where the line waits for one, or in the place of the last one. */
export function put(sum: Sum, number: Token): Sum {
  if (sum.counted !== null) return { tokens: [number], counted: null, again: sum.again };
  const last = sum.tokens.at(-1);
  // `2π` is a product, while a number beside a number would be another number.
  const takes = last?.kind === 'typed' && number.kind === 'value' && number.name === undefined;
  return { ...sum, tokens: [...(takes ? sum.tokens.slice(0, -1) : sum.tokens), number] };
}

/** What the line is worth now; zero while it is empty. */
export const worth = (sum: Sum, rad: boolean): number => evaluate(sum.tokens, rad) ?? 0;
