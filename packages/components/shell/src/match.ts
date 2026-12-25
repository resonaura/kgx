/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// How well a name answers what a person types: in haste, with the wrong keyboard, or by initials.

/** The same keys on the keyboards that people forget to switch. */
const LATIN = "`qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const RUSSIAN = 'ёйцукенгшщзхъфывапролджэячсмитьбю';
const UKRAINIAN = "'йцукенгшщзхїфівапролджєячсмитьбю";

const keysTo = (from: string, to: string): ReadonlyMap<string, string> =>
  new Map([...from].map((key, index) => [key, to[index] ?? key]));
const SWAPS = [
  keysTo(LATIN, RUSSIAN),
  keysTo(LATIN, UKRAINIAN),
  keysTo(RUSSIAN, LATIN),
  keysTo(UKRAINIAN, LATIN),
];

/** Without marks and capitals, as names are compared. */
export const plainText = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase().trim();

/** What the same keys would have written on another keyboard. */
export function otherLayouts(text: string): readonly string[] {
  const typed = text.toLocaleLowerCase();
  const made = SWAPS.map((swap) => [...typed].map((key) => swap.get(key) ?? key).join(''));
  return [...new Set(made)].filter((other) => other !== typed);
}

const wordsOf = (text: string): readonly string[] =>
  text.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '');

/** Whether `typed` begins `word` with at most `most` slips: a letter more, less, other or swapped. */
function slips(typed: string, word: string, most: number): number {
  let before: number[] = [];
  let row = Array.from({ length: word.length + 1 }, (_, at) => at);
  for (let line = 1; line <= typed.length; line += 1) {
    const next = [line];
    for (let at = 1; at <= word.length; at += 1) {
      const same = typed[line - 1] === word[at - 1];
      let cost = Math.min(
        (row[at] ?? 0) + 1,
        (next[at - 1] ?? 0) + 1,
        (row[at - 1] ?? 0) + (same ? 0 : 1),
      );
      const swapped = typed[line - 1] === word[at - 2] && typed[line - 2] === word[at - 1];
      if (line > 1 && at > 1 && swapped) cost = Math.min(cost, (before[at - 2] ?? 0) + 1);
      next.push(cost);
    }
    if (Math.min(...next) > most) return Infinity;
    before = row;
    row = next;
  }
  // The rest of the word is not typed yet.
  return Math.min(...row.slice(Math.max(0, typed.length - most)));
}

function direct(sought: string, name: string): number {
  if (name === sought) return 1;
  if (name.startsWith(sought)) return 0.9;
  const words = wordsOf(name);
  if (words.some((word) => word.startsWith(sought))) return 0.8;
  const parts = wordsOf(sought);
  if (parts.length > 1 && parts.every((part) => words.some((word) => word.startsWith(part))))
    return 0.75;
  const initials = words.map((word) => word[0]).join('');
  if (sought.length > 1 && initials.startsWith(sought)) return 0.7;
  if (sought.length > 1 && name.includes(sought)) return 0.6;
  const most = sought.length >= 8 ? 2 : sought.length >= 4 ? 1 : 0;
  if (most > 0) {
    const fewest = Math.min(...[name, ...words].map((word) => slips(sought, word, most)));
    if (fewest <= most) return 0.5 - fewest * 0.05;
  }
  return 0;
}

/**
 * From 0, which is no match, to 1, which is the name itself. Other words for the same thing count
 * less than its name, and what the keys mean on another keyboard less than what was typed.
 */
export function matchName(query: string, name: string, more: readonly string[] = []): number {
  const sought = plainText(query);
  if (sought === '') return 0;
  const names = [plainText(name)];
  const others = more.map(plainText);
  const best = (typed: string): number =>
    Math.max(
      ...names.map((one) => direct(typed, one)),
      // A slip counts in the name alone: among many short words everything is near to something.
      ...others.map((one) => direct(typed, one)).map((score) => (score < 0.6 ? 0 : score * 0.85)),
    );
  const own = best(sought);
  if (own >= 0.6) return own;
  const swapped = sought.length < 2 ? [] : otherLayouts(query.trim()).map(plainText);
  return Math.max(own, ...swapped.map((typed) => best(typed) * 0.9));
}
