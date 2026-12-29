/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

const LETTER = /\p{L}/u;
const DIGIT = /\d/;
/** Signs that look alike, as a figure and as a letter of either script. */
const FIGURES: Readonly<Record<string, string>> = {
  O: '0',
  o: '0',
  О: '0',
  о: '0',
  l: '1',
  I: '1',
  '|': '1',
  З: '3',
  з: '3',
  S: '5',
  Б: '6',
  B: '8',
  В: '8',
};
const LATIN: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'l',
  '|': 'l',
  '5': 's',
  '8': 'B',
};
const CYRILLIC: Readonly<Record<string, string>> = { '0': 'о', '3': 'з', '6': 'б' };

const count = (word: string, test: RegExp): number =>
  [...word].filter((sign) => test.test(sign)).length;
const isCapital = (sign: string | undefined): boolean =>
  sign !== undefined && LETTER.test(sign) && sign === sign.toUpperCase();
const isSmall = (sign: string | undefined): boolean =>
  sign !== undefined && LETTER.test(sign) && sign === sign.toLowerCase();

const SAME_FORM = /^[COSVWXZВГЖЗИЙКЛМНОПСТХЦЧШЩЪЫЬЭЮЯ]$/;
/** English words with a capital I at their beginning, which looks like a small l. */
const WITH_I =
  /^l(?=(?:'[a-z]+|[fnst]|t's|nto|nput|nfo\w*|mage\w*|mport\w*|nstall\w*|nternet|ndex|tem\w*|nside|nsert|tal\w+)\b)/;

function word(given: string): string {
  const text = given
    .replace(/^0(?=[a-z]{1,2}$)/, 'o')
    .replace(/(?<=[a-z]{4}[ae])1$/, 'l')
    .replace(/(?<=[a-z])[[\]!|](?=[a-z])/g, 'l')
    // Figures between letters of one word.
    .replace(/^[A-Za-z][01A-Za-z]+[a-z]$/, (all) => all.replace(/0/g, 'o').replace(/1/g, 'l'));
  const [letters, digits] = [count(text, LETTER), count(text, DIGIT)];
  let signs = [...text];
  if (digits > 0 && digits >= letters && !/\p{L}{2}/u.test(text.replace(/[OoОоlI]/g, '')))
    signs = signs.map((sign, at) => {
      // The letter of a unit stays: `5B` and not `58`.
      const last = at === signs.length - 1 && signs.length > 1 && !/[OoОоlI|]/.test(sign);
      return last ? sign : (FIGURES[sign] ?? sign);
    });
  else if (letters > digits && digits > 0) {
    const letter = /[а-яёіїєґ]/i.test(text) ? CYRILLIC : LATIN;
    signs = signs.map((sign, at) => {
      const other = letter[sign];
      const [before, after] = [signs[at - 1], signs[at + 1]];
      if (other === undefined || (!LETTER.test(before ?? '') && !LETTER.test(after ?? '')))
        return sign;
      // A number at the end of a word is a number: `Phase 1`, `sha256`.
      if (/^\d+$/.test(signs.slice(at).join('')) && at > 0 && sign !== '0') return sign;
      return isCapital(before) && !isSmall(after) ? other.toUpperCase() : other;
    });
  }
  // An I between small letters is an l, and an l among capitals is an I.
  signs = signs.map((sign, at) => {
    const [before, after] = [signs[at - 1], signs[at + 1]];
    if ((sign === 'I' || sign === '|') && isSmall(before)) return 'l';
    if (
      (sign === 'l' || sign === '|') &&
      isCapital(before) &&
      (after === undefined || isCapital(after))
    )
      return 'I';
    return sign;
  });
  // A letter that is only larger as a capital is a small one after a small one.
  signs = signs.map((sign, at) =>
    SAME_FORM.test(sign) && isSmall(signs[at - 1]) && !isCapital(signs[at + 1])
      ? sign.toLowerCase()
      : sign,
  );
  const joined = signs.join('');
  if (joined === 'l' || joined === '|') return 'I';
  return (
    joined
      .replace(WITH_I, 'I')
      .replace(/^[I|l](?=[A-Z])/, 'I')
      // Two of them that touch look like an H.
      .replace(/(?<=[a-z])H(?=[a-z]|$)/g, 'll')
      .replace(/(?<=[a-z])I(?=[a-z])/g, 'l')
      .replace(/''/g, '"')
  );
}

/** The words of a line, where signs that look alike are told by their neighbours. */
export const settled = (words: readonly string[]): string =>
  words
    .map(word)
    .join(' ')
    .replace(/ (?=[,.;:!?)](?:\s|\d|$))/g, '');
