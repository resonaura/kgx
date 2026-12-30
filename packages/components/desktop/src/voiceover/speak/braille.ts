/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The dots of six that make a letter, by the number of the dot. */
const LATIN: Readonly<Record<string, string>> = {
  a: '1',
  b: '12',
  c: '14',
  d: '145',
  e: '15',
  f: '124',
  g: '1245',
  h: '125',
  i: '24',
  j: '245',
  k: '13',
  l: '123',
  m: '134',
  n: '1345',
  o: '135',
  p: '1234',
  q: '12345',
  r: '1235',
  s: '234',
  t: '2345',
  u: '136',
  v: '1236',
  w: '2456',
  x: '1346',
  y: '13456',
  z: '1356',
};
/** Of Russian; the letters that Ukrainian adds are from its own table. */
const CYRILLIC: Readonly<Record<string, string>> = {
  а: '1',
  б: '12',
  в: '2456',
  г: '1245',
  д: '145',
  е: '15',
  ё: '16',
  ж: '245',
  з: '1356',
  и: '24',
  й: '12346',
  к: '13',
  л: '123',
  м: '134',
  н: '1345',
  о: '135',
  п: '1234',
  р: '1235',
  с: '234',
  т: '2345',
  у: '136',
  ф: '124',
  х: '125',
  ц: '14',
  ч: '12345',
  ш: '156',
  щ: '1346',
  ъ: '12356',
  ы: '2346',
  ь: '23456',
  э: '246',
  ю: '1256',
  я: '1246',
  і: '1346',
  ї: '1456',
  є: '345',
  ґ: '12456',
};
const SIGNS: Readonly<Record<string, string>> = {
  ',': '2',
  ';': '23',
  ':': '25',
  '.': '256',
  '!': '235',
  '?': '236',
  "'": '3',
  '’': '3',
  '-': '36',
  '–': '36',
  '—': '36',
  '(': '2356',
  ')': '2356',
  '"': '356',
  '“': '236',
  '”': '356',
  '/': '34',
  '*': '35',
  '+': '346',
  '=': '123456',
  '@': '4',
  '#': '3456',
  '%': '146',
  '&': '12346',
  _: '456',
  '…': '256',
};
const NUMBER = '3456';
const DIGITS = 'jabcdefghi';

const cell = (dots: string): string =>
  String.fromCodePoint(0x2800 + [...dots].reduce((sum, dot) => sum + (1 << (Number(dot) - 1)), 0));
const plain = (letter: string): string => letter.normalize('NFD').replace(/\p{M}/gu, '');

/**
 * The text in braille, letter by letter. What has no sign of its own is a full cell, so that nobody
 * takes it for a space.
 */
export function brailleOf(text: string, dots: 6 | 8): string {
  let cells = '';
  let counts = false;
  let loud = false;
  const letters = [...text];
  letters.forEach((letter, at) => {
    if (/\s/.test(letter)) {
      counts = false;
      loud = false;
      cells += cell('');
      return;
    }
    if (/^[0-9]$/.test(letter)) {
      if (!counts) cells += cell(NUMBER);
      counts = true;
      cells += cell(LATIN[DIGITS[Number(letter)] ?? 'j'] ?? '');
      return;
    }
    const low = letter.toLowerCase();
    const known = LATIN[low] ?? CYRILLIC[low] ?? LATIN[plain(low)] ?? CYRILLIC[plain(low)];
    if (known === undefined) {
      const sign = SIGNS[letter];
      // A point or a comma between digits does not end the number.
      if (!(counts && (letter === '.' || letter === ','))) counts = false;
      cells += cell(sign ?? '123456');
      return;
    }
    // After a number a letter that is also a digit needs a sign that it is none.
    if (counts && /[a-j]/.test(low)) cells += cell('56');
    counts = false;
    if (letter === low) loud = false;
    else if (dots === 8) {
      cells += cell(`${known}7`);
      return;
    } else {
      const next = letters[at + 1] ?? '';
      const word = next !== next.toLowerCase();
      if (!loud) cells += cell('6') + (word ? cell('6') : '');
      loud = word;
    }
    cells += cell(known);
  });
  return cells;
}

/** The part of a line that a display with so many cells has at once. */
export function brailleLines(cells: string, width: number): readonly string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of cells.split(cell(''))) {
    let rest = word;
    while ([...rest].length > width) {
      if (line) lines.push(line);
      line = '';
      lines.push([...rest].slice(0, width).join(''));
      rest = [...rest].slice(width).join('');
    }
    if (line && [...line].length + 1 + [...rest].length > width) {
      lines.push(line);
      line = rest;
    } else line = line ? line + cell('') + rest : rest;
  }
  if (line || lines.length === 0) lines.push(line);
  return lines;
}
