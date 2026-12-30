/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../locale/messages.js';
import type { Pronunciation, Punctuation } from '../settings.js';
import type { Words } from './words.js';

/** Which signs are said, from those that matter most in what a computer shows. */
const SIGNS: readonly (readonly [string, Message, Exclude<Punctuation, 'none'>])[] = [
  ['@', 'at', 'some'],
  ['#', 'number sign', 'some'],
  ['%', 'spokenPercent', 'some'],
  ['&', 'and', 'some'],
  ['+', 'plus', 'some'],
  ['=', 'equals', 'some'],
  ['*', 'star', 'some'],
  ['/', 'slash', 'some'],
  ['\\', 'backslash', 'some'],
  ['<', 'less than', 'some'],
  ['>', 'greater than', 'some'],
  ['|', 'vertical bar', 'some'],
  ['~', 'tilde', 'some'],
  ['^', 'caret', 'some'],
  ['_', 'underscore', 'some'],
  ['(', 'left parenthesis', 'most'],
  [')', 'right parenthesis', 'most'],
  ['[', 'left bracket', 'most'],
  [']', 'right bracket', 'most'],
  ['{', 'left brace', 'most'],
  ['}', 'right brace', 'most'],
  ['•', 'bullet', 'most'],
  ['"', 'quote', 'most'],
  ['“', 'quote', 'most'],
  ['”', 'quote', 'most'],
  ['—', 'dash', 'most'],
  ['–', 'dash', 'most'],
  [':', 'colon', 'all'],
  [';', 'semicolon', 'all'],
  [',', 'comma', 'all'],
  ['.', 'spokenPeriod', 'all'],
  ['!', 'exclamation mark', 'all'],
  ['?', 'question mark', 'all'],
  ["'", 'apostrophe', 'all'],
  ['’', 'apostrophe', 'all'],
  ['-', 'hyphen', 'all'],
  ['…', 'ellipsis', 'all'],
];
const DEPTH: Readonly<Record<Punctuation, number>> = { none: 0, some: 1, most: 2, all: 3 };
const NAMES = new Map(SIGNS.map(([sign, name, level]) => [sign, { name, depth: DEPTH[level] }]));

/** The name of one sign, for the person who writes it or reads letter by letter. */
export function signWords(sign: string, t: Words): string {
  if (sign === ' ' || sign === '\u00a0') return t('spokenSpace');
  if (sign === '\n') return t('new line');
  if (sign === '\t') return t('tab key');
  const known = NAMES.get(sign);
  if (known) return t(known.name);
  return sign !== sign.toLowerCase() ? t('capital {letter}', { letter: sign }) : sign;
}

const escaped = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

/** The text as the voice gets it: words of the person first, then the names of the signs. */
export function spokenText(
  text: string,
  {
    punctuation,
    pronunciations,
  }: { readonly punctuation: Punctuation; readonly pronunciations: readonly Pronunciation[] },
  app: string | null,
  t: Words,
): string {
  let said = text;
  for (const { text: from, say, app: only, exact } of pronunciations) {
    if (from.trim() === '' || (only !== null && only !== app)) continue;
    // Only whole words: `re` must not change `are`.
    const edge = (sign: string | undefined): string =>
      /[\p{L}\p{N}]/u.test(sign ?? '') ? '\\p{L}\\p{N}' : '';
    const [before, after] = [edge(from[0]), edge(from.at(-1))];
    const pattern = `${before && `(?<![${before}])`}${escaped(from)}${after && `(?![${after}])`}`;
    said = said.replace(new RegExp(pattern, exact ? 'gu' : 'giu'), () => say);
  }
  const depth = DEPTH[punctuation];
  if (depth === 0) {
    // A pause stays where a sentence ends.
    return said
      .replace(/[^\p{L}\p{N}\p{M}\s.,!?;:'’-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return [...said]
    .map((sign, at, all) => {
      const known = NAMES.get(sign);
      if (!known || known.depth > depth) return sign;
      const inside =
        /[\p{L}\p{N}]/u.test(all[at - 1] ?? '') && /[\p{L}\p{N}]/u.test(all[at + 1] ?? '');
      // The sign in `3.5` and `it's` belongs to the word.
      if (inside && (sign === '.' || sign === ',' || sign === "'" || sign === '’')) return sign;
      return ` ${t(known.name)}${/[.,!?;:]/.test(sign) ? sign : ''} `;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,!?;:])/g, '$1')
    .trim();
}
