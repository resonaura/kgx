/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The Englishes there are words for. The messages are written in the American one. */
export const ENGLISHES = ['en-US', 'en-GB', 'en-CA'] as const;
export type English = (typeof ENGLISHES)[number];

/** Where people write as in Britain; Canada has a way of its own, and the rest gets the American. */
const BRITISH: ReadonlySet<string> = new Set(
  'GB IE AU NZ ZA IN PK BD LK MT CY SG MY HK KE NG GH UG TZ ZW ZM BW GI JE GG IM FJ'.split(' '),
);

export const englishOf = (region: string): English =>
  region === 'CA' ? 'en-CA' : BRITISH.has(region) ? 'en-GB' : 'en-US';

/** American, British, Canadian. Whole words, so that no name is changed that only begins so. */
const WORDS: readonly (readonly [string, string, string])[] = [
  ...['', 's', 'ed', 'ing', 'ful'].map(
    (end) => [`color${end}`, `colour${end}`, `colour${end}`] as const,
  ),
  ...['', 's', 'ed'].map((end) => [`favor${end}`, `favour${end}`, `favour${end}`] as const),
  ...['', 's'].flatMap((end) => [
    [`favorite${end}`, `favourite${end}`, `favourite${end}`] as const,
    [`behavior${end}`, `behaviour${end}`, `behaviour${end}`] as const,
    [`neighbor${end}`, `neighbour${end}`, `neighbour${end}`] as const,
    [`catalog${end}`, `catalogue${end}`, `catalogue${end}`] as const,
    [`center${end}`, `centre${end}`, `centre${end}`] as const,
    [`kilometer${end}`, `kilometre${end}`, `kilometre${end}`] as const,
    [`meter${end}`, `metre${end}`, `metre${end}`] as const,
    [`liter${end}`, `litre${end}`, `litre${end}`] as const,
    [`gray${end}`, `grey${end}`, `grey${end}`] as const,
  ]),
  ['centered', 'centred', 'centred'],
  ['centering', 'centring', 'centring'],
  ['grayscale', 'greyscale', 'greyscale'],
  ['canceled', 'cancelled', 'cancelled'],
  ['canceling', 'cancelling', 'cancelling'],
  ['labeled', 'labelled', 'labelled'],
  ['traveling', 'travelling', 'travelling'],
  ['trash', 'bin', 'trash'],
  // Canada writes these as America does.
  ...[
    'authoriz',
    'customiz',
    'maximiz',
    'minimiz',
    'optimiz',
    'organiz',
    'personaliz',
    'recogniz',
    'summariz',
    'synchroniz',
  ].flatMap((stem) =>
    ['e', 'es', 'ed', 'ing', 'ation'].map((end) => {
      const word = `${stem}${end}`;
      return [word, `${stem.slice(0, -1)}s${end}`, word] as const;
    }),
  ),
  ...['e', 'ed', 'ing'].map((end) => [`analyz${end}`, `analys${end}`, `analyz${end}`] as const),
];

const TABLES: Readonly<Record<'en-GB' | 'en-CA', ReadonlyMap<string, string>>> = {
  'en-GB': new Map(WORDS.map(([american, british]) => [american, british])),
  'en-CA': new Map(WORDS.map(([american, , canadian]) => [american, canadian])),
};

function asWritten(like: string, word: string): string {
  if (like.length > 1 && like === like.toUpperCase()) return word.toUpperCase();
  const [first = ''] = like;
  return first === first.toUpperCase() ? word.slice(0, 1).toUpperCase() + word.slice(1) : word;
}

/** A message as people of that English write it. What stands in braces is the name of a value. */
export function spelled(message: string, english: English): string {
  if (english === 'en-US') return message;
  const table = TABLES[english];
  return message.replace(/\{\w+\}|[A-Za-z]+/g, (word, at: number) => {
    // A metre is a length, and a meter measures something.
    if (/^meters?$/i.test(word) && /colou?r $/i.test(message.slice(0, at))) return word;
    const other = table.get(word.toLowerCase());
    return other === undefined ? word : asWritten(word, other);
  });
}
