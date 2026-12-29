/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { linkTo } from '../../links.js';
import { phrase } from '../../../locale/phrase.js';
import { isFormat, madePicture } from '../engine/picture.js';
import { filesOf } from '../engine/items.js';
import { Trouble, type Action } from './types.js';

const base = { category: 'apps' } as const;
const some = (text: string): string => {
  if (text.trim() === '') throw new Trouble('There is no text to use.');
  return text;
};
const mail = (to: string, subject: string, body: string): string => {
  const parts = [
    subject === '' ? '' : `subject=${encodeURIComponent(subject)}`,
    body === '' ? '' : `body=${encodeURIComponent(body)}`,
  ].filter(Boolean);
  const people = to
    .split(/[,;\n]/)
    .map((one) => one.trim())
    .filter(Boolean)
    .map((one) => encodeURIComponent(one).replaceAll('%40', '@'));
  return `mailto:${people.join(',')}${parts.length > 0 ? `?${parts.join('&')}` : ''}`;
};

export const APPS: readonly Action[] = [
  {
    ...base,
    id: 'reminder',
    app: 'reminders',
    name: 'Create Reminder',
    glyph: 'check',
    hue: 'orange',
    line: 'Add {text} to Reminders',
    about: 'Writes down something to do. A day and a time in the text are understood.',
    params: [{ id: 'text', name: 'Reminder', kind: 'text' }],
    run: async (given, { host }) =>
      void (await host.order({
        do: 'open',
        app: 'reminders',
        what: [linkTo('new-reminder', some(given.text('text')))],
      })),
  },
  {
    ...base,
    id: 'note',
    app: 'notes',
    name: 'Create Note',
    glyph: 'note',
    hue: 'yellow',
    line: 'Create note with {text}',
    about: 'Writes a new note. Its first line is the title.',
    params: [{ id: 'text', name: 'Text', kind: 'lines' }],
    run: async (given, { host }) =>
      void (await host.order({
        do: 'open',
        app: 'notes',
        what: [linkTo('new-note', some(given.text('text')))],
      })),
  },
  {
    ...base,
    id: 'sticky',
    app: 'stickies',
    name: 'Create Sticky',
    glyph: 'note',
    hue: 'yellow',
    line: 'Stick {text} on the desktop',
    about: 'Puts a note on the desktop.',
    params: [{ id: 'text', name: 'Text', kind: 'lines' }],
    run: async (given, { host }) =>
      void (await host.order({
        do: 'open',
        app: 'stickies',
        what: [linkTo('new-note', some(given.text('text')))],
      })),
  },
  {
    ...base,
    id: 'mail',
    app: 'mail',
    name: 'Send Mail',
    glyph: 'mail',
    hue: 'blue',
    line: 'Write {body} to {to}',
    about: 'Opens a new letter with everything filled in. You send it yourself.',
    params: [
      { id: 'body', name: 'Message', kind: 'lines' },
      { id: 'to', name: 'Recipients', kind: 'text' },
      { id: 'subject', name: 'Subject', kind: 'text' },
    ],
    run: async (given, { host }) =>
      void (await host.order({
        do: 'open',
        app: 'mail',
        what: [mail(given.text('to'), given.text('subject'), given.text('body'))],
      })),
  },
  {
    ...base,
    id: 'record',
    app: 'voice',
    name: 'Start Voice Memo',
    glyph: 'mic',
    hue: 'red',
    line: 'Start a voice memo',
    about: 'Opens Voice Memos and begins to record.',
    params: [],
    run: async (_given, { host }) =>
      void (await host.order({ do: 'open', app: 'voice', what: [linkTo('record', 'new')] })),
  },
  {
    ...base,
    id: 'resize',
    app: 'viewer',
    name: 'Resize Image',
    glyph: 'picture',
    hue: 'teal',
    line: 'Resize {input} to {width} × {height}',
    about: 'Makes a picture larger or smaller. A side without a number follows the other one.',
    gives: 'Resized Image',
    params: [
      { id: 'input', name: 'Image', kind: 'flow' },
      { id: 'width', name: 'Width', kind: 'number', initial: '640', least: 0, most: 8192 },
      { id: 'height', name: 'Height', kind: 'number', initial: '0', least: 0, most: 8192 },
    ],
    run: (given) =>
      Promise.all(
        filesOf(given.content('input')).map((file) =>
          madePicture(file, { width: given.number('width'), height: given.number('height') }),
        ),
      ),
  },
  {
    ...base,
    id: 'convert',
    app: 'viewer',
    name: 'Convert Image',
    glyph: 'picture',
    hue: 'teal',
    line: 'Convert {input} to {format}',
    about: 'Writes a picture in another format.',
    gives: 'Converted Image',
    params: [
      { id: 'input', name: 'Image', kind: 'flow' },
      {
        id: 'format',
        name: 'Format',
        kind: 'choice',
        initial: 'jpeg',
        choices: [
          ['png', 'PNG'],
          ['jpeg', 'JPEG'],
          ['webp', 'WebP'],
          ['pdf', 'PDF'],
        ],
      },
    ],
    run: (given) => {
      const format = given.choice('format');
      if (!isFormat(format)) throw new Trouble('This format cannot be written here.');
      return Promise.all(
        filesOf(given.content('input')).map((file) => madePicture(file, { format })),
      );
    },
  },
  {
    ...base,
    id: 'quote',
    app: 'stocks',
    name: 'Get Stock Quote',
    glyph: 'chart',
    hue: 'green',
    line: 'Get the price of {symbol}',
    about:
      'Tells what a share, a coin or a currency costs. Without a key in Stocks the prices of shares are simulated.',
    gives: 'Stock Quote',
    params: [{ id: 'symbol', name: 'Symbol', kind: 'text' }],
    run: async (given, { host, signal }) => {
      const symbol = given.text('symbol').trim().toUpperCase();
      const price = await host.quote?.(symbol, signal);
      if (!price) throw new Trouble(phrase('There is no price of “{symbol}”.', { symbol }));
      const change = price.price - price.before;
      return [
        {
          type: 'dictionary',
          fields: {
            ...price,
            change: Number(change.toFixed(4)),
            percent: price.before === 0 ? 0 : Number(((change / price.before) * 100).toFixed(2)),
          },
        },
      ];
    },
  },
  {
    ...base,
    id: 'print',
    name: 'Print File',
    glyph: 'print',
    hue: 'gray',
    line: 'Print {input}',
    about: 'Sends files to the printer.',
    params: [{ id: 'input', name: 'File', kind: 'flow' }],
    run: async (given, { host }) => {
      const files = filesOf(given.content('input'));
      if (files.length === 0) throw new Trouble('No file is chosen.');
      if (!host.print) throw new Trouble('Nothing can be printed here.');
      for (const file of files) await host.print(file);
    },
  },
  {
    ...base,
    id: 'scene',
    app: 'haus',
    name: 'Activate Home Scene',
    glyph: 'home',
    hue: 'orange',
    line: 'Activate {scene}',
    about: 'Begins a scene of your home in Haus.',
    params: [{ id: 'scene', name: 'Scene', kind: 'from', source: 'scenes' }],
    run: (given, { haus, signal }) => {
      if (given.text('scene') === '') throw new Trouble('No scene is chosen.');
      return haus.activate(given.text('scene'), signal);
    },
  },
  {
    ...base,
    id: 'thing',
    app: 'haus',
    name: 'Control Home Device',
    glyph: 'home',
    hue: 'orange',
    line: 'Turn {thing} {to}',
    about: 'Turns a lamp, a socket or another device of Haus on or off.',
    params: [
      { id: 'thing', name: 'Device', kind: 'from', source: 'things' },
      {
        id: 'to',
        name: 'Operation',
        kind: 'choice',
        initial: 'toggle',
        choices: [
          ['on', 'On'],
          ['off', 'Off'],
          ['toggle', 'Toggle'],
        ],
      },
    ],
    run: (given, { haus, signal }) => {
      const to = given.choice('to');
      if (given.text('thing') === '') throw new Trouble('No device is chosen.');
      return haus.turn(given.text('thing'), to === 'on' || to === 'off' ? to : 'toggle', signal);
    },
  },
];
