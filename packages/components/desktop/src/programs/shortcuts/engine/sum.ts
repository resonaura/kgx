/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { evaluate, type Token } from '../../calculator/model/expression.js';
import { isFunction } from '../../calculator/model/functions.js';

const SIGNS = {
  '+': '+',
  '*': '×',
  '×': '×',
  '·': '×',
  '/': '÷',
  '÷': '÷',
  ':': '÷',
  '^': '^',
  '**': '^',
} as const;
const isSign = (sign: string): sign is keyof typeof SIGNS => Object.hasOwn(SIGNS, sign);
const PARTS = /\s*(\d+(?:[.,]\d+)?(?:e[-+]?\d+)?|\*\*|[a-zπ]+|[-+*/×÷·:^−()%!²³√])/giy;
const NAMES: Readonly<Record<string, string>> = { sqrt: '√', cbrt: '∛', log: 'log₁₀' };

/** Works out a sum as people write it: `(3 + 4) * 2`. Null where it is none. */
export function workedOut(text: string): number | null {
  const tokens: Token[] = [];
  const wanted = text.trim();
  PARTS.lastIndex = 0;
  let at = 0;
  while (at < wanted.length) {
    const found = PARTS.exec(wanted);
    const [all, part = ''] = found ?? [];
    if (all === undefined) return null;
    at = PARTS.lastIndex;
    const before = tokens.at(-1);
    const after =
      before !== undefined && ['typed', 'value', 'close', 'after'].includes(before.kind);
    const word = NAMES[part.toLowerCase()] ?? part.toLowerCase();
    if (/^\d/.test(part)) tokens.push({ kind: 'value', value: Number(part.replace(',', '.')) });
    else if (word === 'pi' || word === 'π') tokens.push({ kind: 'value', value: Math.PI });
    else if (part === '-' || part === '−')
      tokens.push(after ? { kind: 'between', name: '−' } : { kind: 'minus' });
    else if (part === '(') tokens.push({ kind: 'open' });
    else if (part === ')') tokens.push({ kind: 'close' });
    else if (part === '%' || part === '!' || part === '²' || part === '³')
      tokens.push({ kind: 'after', name: part });
    else if (isSign(part)) {
      if (!after && part === '+') continue;
      tokens.push({ kind: 'between', name: SIGNS[part] });
    } else if (isFunction(word)) {
      tokens.push({ kind: 'open', name: word });
      // The bracket after the name is the one that the name has brought.
      const rest = /\s*\(/y;
      rest.lastIndex = at;
      if (!rest.test(wanted)) return null;
      at = rest.lastIndex;
      PARTS.lastIndex = at;
    } else return null;
  }
  return tokens.length === 0 ? null : evaluate(tokens, true);
}
