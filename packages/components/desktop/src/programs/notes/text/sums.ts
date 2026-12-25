/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { blockText } from './runs.js';
import type { Block } from './types.js';

type Names = ReadonlyMap<string, number>;

const TOKEN = /\s*(\d+(?:[.,]\d+)*|\p{L}[\p{L}\d_]*|[-+*/×÷−^%()])/uy;

/** Works out a sum such as `2 × (3 + 4)`; `null` for what is not one. */
export function workOut(text: string, names: Names = new Map()): number | null {
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  const source = text.trimEnd();
  while (TOKEN.lastIndex < source.length) {
    const found = TOKEN.exec(source);
    if (!found?.[1]) return null;
    tokens.push(found[1]);
  }
  let at = 0;
  const take = (...signs: readonly string[]): string | undefined => {
    const token = tokens[at];
    if (token === undefined || !signs.includes(token)) return undefined;
    at += 1;
    return token;
  };
  const atom = (): number => {
    if (take('(')) {
      const value = sum();
      return take(')') ? value : Number.NaN;
    }
    const token = tokens[at];
    at += 1;
    if (token === undefined) return Number.NaN;
    if (/^\d/.test(token))
      return Number(token.replaceAll(/,(?=\d{3}(?:\D|$))/g, '').replace(',', '.'));
    return names.get(token.toLowerCase()) ?? Number.NaN;
  };
  const power = (): number => {
    if (take('-', '−')) return -power();
    let value = atom();
    while (take('%')) value /= 100;
    return take('^') ? value ** power() : value;
  };
  const product = (): number => {
    let value = power();
    for (let sign = take('*', '×', '/', '÷'); sign; sign = take('*', '×', '/', '÷')) {
      const next = power();
      value = sign === '*' || sign === '×' ? value * next : value / next;
    }
    return value;
  };
  function sum(): number {
    let value = product();
    for (let sign = take('+', '-', '−'); sign; sign = take('+', '-', '−')) {
      const next = product();
      value = sign === '+' ? value + next : value - next;
    }
    return value;
  }
  const value = tokens.length > 0 ? sum() : Number.NaN;
  return at === tokens.length && Number.isFinite(value) ? value : null;
}

const shown = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });

/**
 * What stands after the lines that end in `=`, by block. A line such as `rent = 900` gives a name
 * to a number for the lines below it.
 */
export function resultsOf(blocks: readonly Block[]): ReadonlyMap<string, string> {
  const names = new Map<string, number>();
  const results = new Map<string, string>();
  for (const block of blocks) {
    const text = blockText(block);
    if (!text.includes('=')) continue;
    const named = /^\s*(\p{L}[\p{L}\d_]*)\s*=\s*(.+)$/u.exec(text);
    if (named?.[1] && named[2]) {
      const value = workOut(named[2].replace(/=\s*$/, ''), names);
      if (value !== null) names.set(named[1].toLowerCase(), value);
      if (value !== null && /=\s*$/.test(named[2])) results.set(block.id, shown.format(value));
      continue;
    }
    if (!/=\s*$/.test(text)) continue;
    const value = workOut(text.replace(/=\s*$/, ''), names);
    if (value !== null) results.set(block.id, shown.format(value));
  }
  return results;
}
