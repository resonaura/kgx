/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Given } from '../actions/types.js';
import { numberOf } from './items.js';

/** Whether the condition of an If is true. Capitals make no difference, as in a search. */
export function meets(given: Given, locale: string): boolean {
  const input = given.content('input');
  const check = given.choice('check');
  const plain = (text: string): string => text.trim().toLocaleLowerCase(locale);
  const [left, right] = [plain(given.text('input')), plain(given.text('value'))];
  if (check === 'any') return left !== '';
  if (check === 'none') return left === '';
  const [first, second] = [numberOf(input), numberOf(given.content('value'))];
  // `5` and `5.0` are the same number; `5 apples` and `5 pears` are not the same.
  const bare = /^[-+−]?[\d\s.,]+%?$/;
  const numbers = first !== null && second !== null && bare.test(left) && bare.test(right);
  switch (check) {
    case 'is':
      return numbers ? first === second : left === right;
    case 'is-not':
      return numbers ? first !== second : left !== right;
    case 'contains':
      return left.includes(right);
    case 'lacks':
      return !left.includes(right);
    case 'begins':
      return left.startsWith(right);
    case 'ends':
      return left.endsWith(right);
    case 'above':
      return first !== null && second !== null && first > second;
    case 'below':
      return first !== null && second !== null && first < second;
    default:
      return false;
  }
}
