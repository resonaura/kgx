/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Rates } from '../host.js';
import { CONVERSION, readAmount } from './units.js';

/** Signs and names of the currencies that are asked for by more than their code. */
const NAMES: readonly (readonly [code: string, names: RegExp])[] = [
  ['USD', /^(\$|dollars?|bucks?|доллар\p{L}*|долар\p{L}*)$/iu],
  ['EUR', /^(€|euros?|евро|євро)$/iu],
  ['GBP', /^(£|pounds? sterling|quid|фунт\p{L}* стерлинг\p{L}*)$/iu],
  ['JPY', /^(¥|yen|иен\p{L}*|йен\p{L}*|єн\p{L}*)$/iu],
  ['UAH', /^(₴|hryvnias?|грн|гривн\p{L}*|гривен\p{L}*|гривень)$/iu],
  ['PLN', /^(zł|zloty\p{L}*|злот\p{L}*)$/iu],
  ['CHF', /^(francs?|франк\p{L}*)$/iu],
  ['CZK', /^(kč|крон чешск\p{L}*)$/iu],
];
const BEFORE = /^([$€£¥₴])\s*(\d[\d ]*(?:[.,]\d+)?)(.*)$/su;

export interface Exchange {
  readonly amount: number;
  readonly from: string;
  readonly to: string;
}

const codeOf = (text: string): string | null => {
  const name = text.trim();
  if (/^\p{Lu}{3}$/u.test(name.toUpperCase()) && /^[a-z]{3}$/i.test(name))
    return name.toUpperCase();
  return NAMES.find(([, names]) => names.test(name))?.[0] ?? null;
};

/** `100 usd to cad`, `$20 in euro`. Whether there are such currencies, the rates say. */
export function exchangeIn(text: string): Exchange | null {
  const written = text.trim().replace(BEFORE, '$2 $1 $3');
  const [, amount = '', one = '', other = ''] = CONVERSION.exec(written) ?? [];
  const [from, to] = [codeOf(one), codeOf(other)];
  return from !== null && to !== null && from !== to
    ? { amount: readAmount(amount), from, to }
    : null;
}

/** Null where one of the two is no currency. */
export function exchange({ amount, from, to }: Exchange, { of }: Rates): number | null {
  const [one, other] = [of[from], of[to]];
  return one && other ? (amount / one) * other : null;
}
