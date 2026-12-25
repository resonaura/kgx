/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { AFTER, BETWEEN, FUNCTIONS, isAfter, isBetween, isFunction } from './functions.js';
import { CONSTANTS } from './sum.js';

/** Numbers one above the other, and signs that take the lowest of them. The last is the lowest. */
export interface Stack {
  readonly numbers: readonly number[];
  /** What is typed now. */
  readonly typed: string | null;
}

export const NO_STACK: Stack = { numbers: [], typed: null };

/** All numbers, with the one that is typed. */
export const lowered = ({ numbers, typed }: Stack): readonly number[] =>
  typed === null ? numbers : [...numbers, Number(typed.replace(/e-?$/, ''))];

const POWERS: Readonly<Record<string, number>> = { eˣ: Math.E, '10ˣ': 10, '2ˣ': 2 };

/** Changes the lowest number. */
function change(stack: Stack, work: (value: number) => number): Stack {
  const all = lowered(stack);
  const last = all.at(-1);
  return last === undefined ? stack : { numbers: [...all.slice(0, -1), work(last)], typed: null };
}

export const pushNumber = (stack: Stack, value: number): Stack => ({
  numbers: [...lowered(stack), value],
  typed: null,
});

export function pressStack(stack: Stack, key: string, rad = false): Stack {
  const { numbers, typed } = stack;
  if (/^[0-9.]$/.test(key)) {
    const before = typed ?? '0';
    if (key === '.' && /[.e]/.test(before)) return stack;
    return { numbers, typed: before === '0' && key !== '.' ? key : before + key };
  }
  if (key === 'EE') return typed?.includes('e') === false ? { numbers, typed: `${typed}e` } : stack;
  if (key === 'AC') return NO_STACK;
  if (key === '⌫' || key === 'C') {
    if (typed === null) return { numbers: numbers.slice(0, -1), typed };
    return { numbers, typed: key === 'C' || typed.length < 2 ? null : typed.slice(0, -1) };
  }
  const all = lowered(stack);
  const last = all.at(-1);
  switch (key) {
    case '=': {
      // Without a new number the lowest one is there twice.
      if (last === undefined) return stack;
      return { numbers: typed === null ? [...numbers, last] : all, typed: null };
    }
    case 'swap': {
      const other = all.at(-2);
      return last === undefined || other === undefined
        ? stack
        : { numbers: [...all.slice(0, -2), last, other], typed: null };
    }
    case 'up':
      return { numbers: [...all.slice(1), ...all.slice(0, 1)], typed: null };
    case 'down':
      return { numbers: [...all.slice(-1), ...all.slice(0, -1)], typed: null };
    case 'drop':
      return { numbers: all.slice(0, -1), typed: null };
    case 'Rand':
      return pushNumber(stack, Math.random());
    case '±':
      if (typed?.includes('e')) {
        return {
          numbers,
          typed: typed.includes('e-') ? typed.replace('e-', 'e') : typed.replace('e', 'e-'),
        };
      }
      return change(stack, (value) => -value);
  }
  const constant = CONSTANTS[key];
  if (constant !== undefined) return pushNumber(stack, constant);
  const base = POWERS[key];
  if (base !== undefined) return change(stack, (value) => base ** value);
  if (isFunction(key)) return change(stack, (value) => FUNCTIONS[key](value, rad));
  if (isAfter(key)) return change(stack, AFTER[key]);
  const above = all.at(-2);
  if (!isBetween(key) || last === undefined || above === undefined) return stack;
  return { numbers: [...all.slice(0, -2), BETWEEN[key].work(above, last)], typed: null };
}
