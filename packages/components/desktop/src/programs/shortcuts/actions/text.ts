/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { textOf } from '../engine/items.js';
import { Trouble, type Action } from './types.js';

const base = { category: 'text' } as const;
const BETWEEN = [
  ['lines', 'New Lines'],
  ['spaces', 'Spaces'],
  ['commas', 'Commas'],
] as const;
const signOf = (id: string): string => (id === 'spaces' ? ' ' : id === 'commas' ? ', ' : '\n');

export const TEXT: readonly Action[] = [
  {
    ...base,
    id: 'text',
    name: 'Text',
    glyph: 'text',
    hue: 'yellow',
    line: 'Text',
    about: 'A text of yours, also with values among the words.',
    gives: 'Text',
    params: [{ id: 'text', name: 'Text', kind: 'lines' }],
    run: (given) => [given.text('text')],
  },
  {
    ...base,
    id: 'number',
    name: 'Number',
    glyph: 'number',
    hue: 'gray',
    line: 'Number {number}',
    about: 'A number, for the actions after it.',
    gives: 'Number',
    params: [{ id: 'number', name: 'Number', kind: 'number', initial: '42' }],
    run: (given) => [given.number('number')],
  },
  {
    ...base,
    id: 'random',
    name: 'Random Number',
    glyph: 'number',
    hue: 'gray',
    line: 'Random number between {from} and {to}',
    about: 'A whole number that nobody knows before.',
    gives: 'Random Number',
    params: [
      { id: 'from', name: 'Minimum', kind: 'number', initial: '1' },
      { id: 'to', name: 'Maximum', kind: 'number', initial: '100' },
    ],
    run: (given) => {
      const [low, high] = [given.number('from'), given.number('to')].toSorted((a, b) => a - b);
      if (low === undefined || high === undefined) return [];
      return [Math.floor(low + Math.random() * (Math.floor(high) - Math.ceil(low) + 1))];
    },
  },
  {
    ...base,
    id: 'date',
    name: 'Date',
    glyph: 'calendar',
    hue: 'red',
    line: 'Get the {what}',
    about: 'The day and the time of now, written as you like.',
    gives: 'Date',
    params: [
      {
        id: 'what',
        name: 'Format',
        kind: 'choice',
        initial: 'both',
        choices: [
          ['both', 'date and time'],
          ['day', 'date'],
          ['time', 'time'],
          ['iso', 'date as 2026-12-31'],
        ],
      },
    ],
    run: (given, { now, locale }) => {
      const at = now();
      const day = new Date(at);
      const two = (part: number): string => String(part).padStart(2, '0');
      switch (given.choice('what')) {
        case 'day':
          return [new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(at)];
        case 'time':
          return [new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(at)];
        case 'iso':
          return [`${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`];
        default:
          return [{ type: 'date', at }];
      }
    },
  },
  {
    ...base,
    id: 'list',
    name: 'List',
    glyph: 'list',
    hue: 'orange',
    line: 'List',
    about: 'Several items, one in each line.',
    gives: 'List',
    params: [{ id: 'items', name: 'Items', kind: 'lines' }],
    run: (given) =>
      given
        .text('items')
        .split('\n')
        .filter((line) => line.trim() !== ''),
  },
  {
    ...base,
    id: 'split',
    name: 'Split Text',
    glyph: 'text',
    hue: 'yellow',
    line: 'Split {input} by {by}',
    about: 'Makes a list out of one text.',
    gives: 'Split Text',
    params: [
      { id: 'input', name: 'Text', kind: 'flow' },
      { id: 'by', name: 'Separator', kind: 'choice', initial: 'lines', choices: BETWEEN },
    ],
    run: (given) => {
      const by = given.choice('by');
      const parts = given
        .text('input')
        .split(by === 'spaces' ? /\s+/ : by === 'commas' ? /\s*,\s*/ : /\r?\n/);
      return parts.filter((part) => part !== '');
    },
  },
  {
    ...base,
    id: 'join',
    name: 'Combine Text',
    glyph: 'text',
    hue: 'yellow',
    line: 'Combine {input} with {by}',
    about: 'Makes one text out of a list.',
    gives: 'Combined Text',
    params: [
      { id: 'input', name: 'Items', kind: 'flow' },
      { id: 'by', name: 'Separator', kind: 'choice', initial: 'lines', choices: BETWEEN },
    ],
    run: (given, { locale }) => [
      given
        .content('input')
        .map((item) => textOf(item, locale))
        .join(signOf(given.choice('by'))),
    ],
  },
  {
    ...base,
    id: 'replace',
    name: 'Replace Text',
    glyph: 'text',
    hue: 'yellow',
    line: 'Replace {find} with {with} in {input}',
    about: 'Puts one text in the place of another, everywhere.',
    gives: 'Updated Text',
    params: [
      { id: 'find', name: 'Find Text', kind: 'text' },
      { id: 'with', name: 'Replace With', kind: 'text' },
      { id: 'input', name: 'Text', kind: 'flow' },
    ],
    run: (given) => {
      const find = given.text('find');
      if (find === '') throw new Trouble('There is no text to look for.');
      return [given.text('input').replaceAll(find, () => given.text('with'))];
    },
  },
  {
    ...base,
    id: 'case',
    name: 'Change Case',
    glyph: 'text',
    hue: 'yellow',
    line: 'Change {input} to {case}',
    about: 'Writes a text in capitals, in small letters, or as a title.',
    gives: 'Updated Text',
    params: [
      { id: 'input', name: 'Text', kind: 'flow' },
      {
        id: 'case',
        name: 'Case',
        kind: 'choice',
        initial: 'upper',
        choices: [
          ['upper', 'UPPERCASE'],
          ['lower', 'lowercase'],
          ['title', 'Capitalize Every Word'],
        ],
      },
    ],
    run: (given, { locale }) => {
      const text = given.text('input');
      const to = given.choice('case');
      if (to === 'upper') return [text.toLocaleUpperCase(locale)];
      const low = text.toLocaleLowerCase(locale);
      if (to === 'lower') return [low];
      return [
        low.replaceAll(
          /(^|[\s(“"-])(\p{L})/gu,
          (_all, before: string, letter: string) => before + letter.toLocaleUpperCase(locale),
        ),
      ];
    },
  },
  {
    ...base,
    id: 'count',
    name: 'Count',
    glyph: 'sum',
    hue: 'gray',
    line: 'Count {what} in {input}',
    about: 'Counts items, words, letters or lines.',
    gives: 'Count',
    params: [
      {
        id: 'what',
        name: 'Type',
        kind: 'choice',
        initial: 'items',
        choices: [
          ['items', 'Items'],
          ['words', 'Words'],
          ['letters', 'Characters'],
          ['lines', 'Lines'],
        ],
      },
      { id: 'input', name: 'Input', kind: 'flow' },
    ],
    run: (given, { locale }) => {
      const what = given.choice('what');
      if (what === 'items') return [given.content('input').length];
      const text = given.text('input');
      if (what === 'lines') return [text === '' ? 0 : text.split('\n').length];
      const parts = [
        ...new Intl.Segmenter(locale, {
          granularity: what === 'words' ? 'word' : 'grapheme',
        }).segment(text),
      ];
      return [
        what === 'words' ? parts.filter(({ isWordLike }) => isWordLike).length : parts.length,
      ];
    },
  },
];
