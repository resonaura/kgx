/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../../../locale/messages.js';
import type { Tell } from '../../../locale/phrase.js';
import type { Glyph } from '../glyphs.js';
import {
  newId,
  type Hue,
  type Library,
  type Ref,
  type Shortcut,
  type Step,
  type Words,
} from './types.js';

/** A step of a template: `$name` in a value is what the step of that name gives. */
interface Draft {
  readonly as?: string;
  readonly action: string;
  readonly values?: Readonly<
    Record<
      string,
      readonly (
        string | Ref | { readonly say: Message } | { readonly from: string; readonly key?: string }
      )[]
    >
  >;
  readonly block?: string;
  readonly part?: Step['part'];
}
export interface Template {
  readonly id: string;
  readonly name: Message;
  readonly about: Message;
  readonly glyph: Glyph;
  readonly hue: Hue;
  readonly group: Message;
  readonly quickAction?: true;
  readonly menuBar?: true;
  readonly steps: readonly Draft[];
}

const INPUT: Ref = { of: 'input' };
const from = (name: string, key?: string) =>
  key === undefined ? { from: name } : { from: name, key };
const say = (text: Message) => ({ say: text });

export const TEMPLATES: readonly Template[] = [
  {
    id: 'evening',
    name: 'Calm Evening',
    about: 'Dark windows, a dim screen, soft sound and no notifications.',
    glyph: 'moon',
    hue: 'violet',
    group: 'Every Day',
    menuBar: true,
    steps: [
      { action: 'appearance', values: { to: ['on'] } },
      { action: 'brightness', values: { level: ['40'] } },
      { action: 'volume', values: { level: ['25'] } },
      { action: 'focus', values: { to: ['on'] } },
    ],
  },
  {
    id: 'morning',
    name: 'Fresh Morning',
    about: 'Light windows, a bright screen, notifications again, and the date read aloud.',
    glyph: 'sun',
    hue: 'orange',
    group: 'Every Day',
    steps: [
      { action: 'appearance', values: { to: ['off'] } },
      { action: 'brightness', values: { level: ['90'] } },
      { action: 'focus', values: { to: ['off'] } },
      { as: 'day', action: 'date', values: { what: ['day'] } },
      { action: 'speak', values: { text: [say('Good morning! Today is'), ' ', from('day'), '.'] } },
    ],
  },
  {
    id: 'tea',
    name: 'Tea Timer',
    about: 'Asks for how many minutes, waits, and tells you when the tea is ready.',
    glyph: 'cup',
    hue: 'amber',
    group: 'Every Day',
    menuBar: true,
    steps: [
      {
        as: 'minutes',
        action: 'ask',
        values: { kind: ['number'], prompt: [say('How many minutes?')], answer: ['4'] },
      },
      { as: 'seconds', action: 'calculate', values: { sum: [from('minutes'), ' * 60'] } },
      { action: 'wait', values: { seconds: [from('seconds')] } },
      { action: 'notify', values: { body: [say('Your tea is ready.')] } },
    ],
  },
  {
    id: 'thought',
    name: 'Catch a Thought',
    about: 'One question, and the answer lies on the desktop, in Notes or in Reminders.',
    glyph: 'spark',
    hue: 'yellow',
    group: 'Work',
    menuBar: true,
    steps: [
      { as: 'thought', action: 'ask', values: { prompt: [say('What is on your mind?')] } },
      { action: 'menu', block: 'where', values: { prompt: [say('Where to?')] } },
      { action: 'menu', block: 'where', part: 'case', values: { title: [say('On the desktop')] } },
      { action: 'sticky', values: { text: [from('thought')] } },
      { action: 'menu', block: 'where', part: 'case', values: { title: [say('Notes')] } },
      { action: 'note', values: { text: [from('thought')] } },
      { action: 'menu', block: 'where', part: 'case', values: { title: [say('Reminders')] } },
      { action: 'reminder', values: { text: [from('thought')] } },
      { action: 'menu', block: 'where', part: 'end' },
    ],
  },
  {
    id: 'halves',
    name: 'Notes Beside Browser',
    about: 'Opens Notes on the left half of the screen, ready to write.',
    glyph: 'window',
    hue: 'teal',
    group: 'Work',
    steps: [
      { action: 'open', values: { app: ['notes'] } },
      { action: 'wait', values: { seconds: ['1'] } },
      { action: 'arrange', values: { place: ['left'] } },
    ],
  },
  {
    id: 'copied',
    name: 'Clean Clipboard',
    about: 'Leaves only the words of what you copied, without spaces around them.',
    glyph: 'clipboard',
    hue: 'blue',
    group: 'Work',
    steps: [
      { as: 'copied', action: 'copied' },
      { as: 'lines', action: 'split', values: { input: [from('copied')], by: ['spaces'] } },
      { as: 'text', action: 'join', values: { input: [from('lines')], by: ['spaces'] } },
      { action: 'copy', values: { input: [from('text')] } },
    ],
  },
  {
    id: 'shot',
    name: 'Screenshot to Desktop',
    about: 'Takes a picture of the screen and writes it as a small JPEG.',
    glyph: 'camera',
    hue: 'gray',
    group: 'Files and Pictures',
    steps: [
      { as: 'shot', action: 'screenshot' },
      {
        as: 'small',
        action: 'resize',
        values: { input: [from('shot')], width: ['1280'], height: ['0'] },
      },
      { as: 'made', action: 'convert', values: { input: [from('small')], format: ['jpeg'] } },
      { action: 'write', values: { input: [from('made')], path: ['~/Desktop/'] } },
    ],
  },
  {
    id: 'smaller',
    name: 'Pictures for the Web',
    about: 'Makes pictures 1600 points wide and writes them as WebP beside your downloads.',
    glyph: 'picture',
    hue: 'teal',
    group: 'Files and Pictures',
    quickAction: true,
    steps: [
      { as: 'small', action: 'resize', values: { input: [INPUT], width: ['1600'], height: ['0'] } },
      { as: 'made', action: 'convert', values: { input: [from('small')], format: ['webp'] } },
      { action: 'write', values: { input: [from('made')], path: ['~/Downloads/'] } },
    ],
  },
  {
    id: 'pack',
    name: 'Pack Files',
    about: 'Puts the chosen files into one archive and asks where to keep it.',
    glyph: 'archive',
    hue: 'amber',
    group: 'Files and Pictures',
    quickAction: true,
    steps: [
      { as: 'pack', action: 'archive', values: { name: [say('Archive')], input: [INPUT] } },
      { action: 'write', values: { input: [from('pack')], path: [] } },
    ],
  },
  {
    id: 'share-price',
    name: 'Price of a Share',
    about: 'Asks for a symbol and tells what it costs now.',
    glyph: 'chart',
    hue: 'green',
    group: 'Knowing',
    steps: [
      { as: 'symbol', action: 'ask', values: { prompt: [say('Which symbol?')], answer: ['AAPL'] } },
      { as: 'quote', action: 'quote', values: { symbol: [from('symbol')] } },
      {
        action: 'alert',
        values: {
          title: [from('quote', 'name')],
          text: [
            from('quote', 'price'),
            ' ',
            from('quote', 'currency'),
            ' (',
            from('quote', 'percent'),
            '%)',
          ],
          cancel: ['no'],
        },
      },
    ],
  },
  {
    id: 'battery',
    name: 'Battery Check',
    about: 'Tells how full the battery is, and warns when it is low.',
    glyph: 'battery',
    hue: 'green',
    group: 'Knowing',
    steps: [
      { as: 'level', action: 'battery' },
      {
        action: 'if',
        block: 'low',
        values: { input: [from('level')], check: ['below'], value: ['20'] },
      },
      { action: 'notify', values: { body: [say('Time to charge:'), ' ', from('level'), '%'] } },
      { action: 'if', block: 'low', part: 'else' },
      { action: 'notify', values: { body: [say('Enough for now:'), ' ', from('level'), '%'] } },
      { action: 'if', block: 'low', part: 'end' },
    ],
  },
  {
    id: 'home',
    name: 'Good Night, Home',
    about: 'Begins a scene in Haus, silences the computer and locks it.',
    glyph: 'home',
    hue: 'violet',
    group: 'Every Day',
    steps: [
      { action: 'scene' },
      { action: 'mute', values: { to: ['on'] } },
      { action: 'focus', values: { to: ['on'] } },
      { action: 'lock' },
    ],
  },
];

/** Makes a shortcut of a template, with its words in the language of the person. */
export function install(template: Template, t: Tell, now: number): Shortcut {
  const names = new Map(template.steps.map(({ as }) => [as, newId()]));
  const blocks = new Map(template.steps.map(({ block }) => [block, newId()]));
  const steps = template.steps.map(({ as, action, values = {}, block, part }): Step => ({
    id: (as === undefined ? undefined : names.get(as)) ?? newId(),
    action,
    values: Object.fromEntries(
      Object.entries(values).map(([key, words]): readonly [string, Words] => [
        key,
        words.map((word): string | Ref => {
          if (typeof word === 'string' || 'of' in word) return word;
          if ('say' in word) return t(word.say);
          return {
            of: 'step',
            id: names.get(word.from) ?? '',
            ...(word.key === undefined ? {} : { key: word.key }),
          };
        }),
      ]),
    ),
    ...(block === undefined ? {} : { block: blocks.get(block) ?? block }),
    ...(part === undefined ? {} : { part }),
  }));
  return {
    id: newId(),
    name: t(template.name),
    glyph: template.glyph,
    hue: template.hue,
    steps,
    created: now,
    edited: now,
    menuBar: template.menuBar === true,
    quickAction: template.quickAction === true,
    share: template.quickAction === true,
  };
}

/** What lies there at the very first start. */
export const firstShortcuts = (t: Tell, now: () => number = Date.now): Library => ({
  shortcuts: ['evening', 'tea', 'thought', 'smaller', 'share-price', 'battery'].flatMap((id) => {
    const template = TEMPLATES.find((one) => one.id === id);
    return template ? [install(template, t, now())] : [];
  }),
  folders: [],
  automations: [],
  runs: [],
  haus: '',
  scripts: false,
});
