/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { base64ToBytes } from '../../media/types.js';
import { fileOf, joined } from '../engine/items.js';
import type { Message } from '../../../locale/messages.js';
import type { Switch } from '../host.js';
import { ARRANGEMENTS, type Arrangement } from '../shell/orders.js';
import { Trouble, type Action } from './types.js';

const SWITCHES = [
  ['on', 'On'],
  ['off', 'Off'],
  ['toggle', 'Toggle'],
] as const;
const switchOf = (word: string): Switch => SWITCHES.find(([id]) => id === word)?.[0] ?? 'toggle';

const PLACES: Readonly<Record<Arrangement, Message>> = {
  fill: 'Fill',
  left: 'Left Half',
  right: 'Right Half',
  top: 'Top Half',
  bottom: 'Bottom Half',
  'top-left': 'Top Left Quarter',
  'top-right': 'Top Right Quarter',
  'bottom-left': 'Bottom Left Quarter',
  'bottom-right': 'Bottom Right Quarter',
  center: 'Center',
  zoom: 'Zoom',
  back: 'Return to Previous Size',
  minimize: 'Minimize',
  'full-screen': 'Full Screen',
};
const base = { category: 'system' } as const;

export const SYSTEM: readonly Action[] = [
  {
    ...base,
    id: 'appearance',
    name: 'Set Appearance',
    glyph: 'moon',
    hue: 'violet',
    line: 'Turn dark appearance {to}',
    about: 'Makes the system dark or light.',
    params: [
      { id: 'to', name: 'Appearance', kind: 'choice', choices: SWITCHES, initial: 'toggle' },
    ],
    run: async (given, { host }) =>
      void (await host.order({ do: 'dark', to: switchOf(given.choice('to')) })),
  },
  {
    ...base,
    id: 'volume',
    name: 'Set Volume',
    glyph: 'sound',
    hue: 'rose',
    line: 'Set volume to {level}%',
    about: 'Makes the sound louder or quieter.',
    params: [{ id: 'level', name: 'Volume', kind: 'number', initial: '50', least: 0, most: 100 }],
    run: async (given, { host }) =>
      void (await host.order({ do: 'volume', to: given.number('level') })),
  },
  {
    ...base,
    id: 'mute',
    name: 'Mute Sound',
    glyph: 'sound',
    hue: 'rose',
    line: 'Turn mute {to}',
    about: 'Silences the computer, or lets it sound again.',
    params: [{ id: 'to', name: 'Mute', kind: 'choice', choices: SWITCHES, initial: 'toggle' }],
    run: async (given, { host }) =>
      void (await host.order({ do: 'mute', to: switchOf(given.choice('to')) })),
  },
  {
    ...base,
    id: 'brightness',
    name: 'Set Brightness',
    glyph: 'sun',
    hue: 'orange',
    line: 'Set brightness to {level}%',
    about: 'Makes the screen brighter or darker.',
    params: [
      { id: 'level', name: 'Brightness', kind: 'number', initial: '50', least: 0, most: 100 },
    ],
    run: async (given, { host }) =>
      void (await host.order({ do: 'brightness', to: given.number('level') })),
  },
  {
    ...base,
    id: 'focus',
    name: 'Set Focus',
    glyph: 'focus',
    hue: 'violet',
    line: 'Turn Do Not Disturb {to}',
    about: 'Keeps notifications quiet, or lets them come again.',
    params: [{ id: 'to', name: 'Focus', kind: 'choice', choices: SWITCHES, initial: 'on' }],
    run: async (given, { host }) =>
      void (await host.order({ do: 'focus', to: switchOf(given.choice('to')) })),
  },
  {
    ...base,
    id: 'lock',
    name: 'Lock Screen',
    glyph: 'lock',
    hue: 'gray',
    line: 'Lock the screen',
    about: 'Locks the computer.',
    params: [],
    run: async (_given, { host }) => void (await host.order({ do: 'lock' })),
  },
  {
    ...base,
    id: 'screenshot',
    name: 'Take Screenshot',
    glyph: 'camera',
    hue: 'gray',
    line: 'Take a screenshot',
    about: 'Takes a picture of the whole screen.',
    gives: 'Screenshot',
    params: [],
    run: async (_given, { host }) => {
      const { name, data }: { readonly name: string; readonly data: string } = JSON.parse(
        await host.order({ do: 'screenshot' }),
      );
      return [fileOf(name, base64ToBytes(data.slice(data.indexOf(',') + 1)))];
    },
  },
  {
    ...base,
    id: 'copied',
    name: 'Get Clipboard',
    glyph: 'clipboard',
    hue: 'blue',
    line: 'Get the clipboard',
    about: 'Gives what was copied last.',
    gives: 'Clipboard',
    params: [],
    run: async (_given, { host }) => {
      const text = await host.clipboard.read();
      return text === null || text === '' ? [] : [text];
    },
  },
  {
    ...base,
    id: 'copy',
    name: 'Copy to Clipboard',
    glyph: 'clipboard',
    hue: 'blue',
    line: 'Copy {input} to clipboard',
    about: 'Puts a text on the clipboard, to paste it elsewhere.',
    params: [{ id: 'input', name: 'Input', kind: 'flow' }],
    run: async (given, { host, locale }) => {
      const content = given.content('input');
      await host.clipboard.write(joined(content, locale));
      return content;
    },
  },
  {
    ...base,
    id: 'open',
    name: 'Open App',
    glyph: 'app',
    hue: 'blue',
    line: 'Open {app}',
    about: 'Opens a program, or brings it to the front.',
    params: [{ id: 'app', name: 'App', kind: 'from', source: 'apps' }],
    run: async (given, { host }) => {
      if (given.text('app') === '') throw new Trouble('No program is chosen.');
      await host.order({ do: 'open', app: given.text('app'), what: [] });
    },
  },
  {
    ...base,
    id: 'quit',
    name: 'Quit App',
    glyph: 'app',
    hue: 'red',
    line: 'Quit {app}',
    about: 'Quits a program.',
    params: [{ id: 'app', name: 'App', kind: 'from', source: 'apps' }],
    run: async (given, { host }) => {
      if (given.text('app') === '') throw new Trouble('No program is chosen.');
      await host.order({ do: 'quit', app: given.text('app') });
    },
  },
  {
    ...base,
    id: 'arrange',
    name: 'Tile Window',
    glyph: 'window',
    hue: 'teal',
    line: 'Move the front window to {place}',
    about: 'Puts the front window on a half or a quarter of the screen, or fills it.',
    params: [
      {
        id: 'place',
        name: 'Position',
        kind: 'choice',
        choices: ARRANGEMENTS.map((id) => [id, PLACES[id]] as const),
        initial: 'left',
      },
    ],
    run: async (given, { host }) => {
      const place = ARRANGEMENTS.find((one) => one === given.choice('place'));
      if (place) await host.order({ do: 'arrange', as: place });
    },
  },
  {
    ...base,
    id: 'output',
    name: 'Set Sound Output',
    glyph: 'speaker',
    hue: 'rose',
    line: 'Play sound through {output}',
    about: 'Plays the sound through other speakers, also those of the network.',
    params: [{ id: 'output', name: 'Sound Output', kind: 'from', source: 'sounds' }],
    run: async (given, { host }) =>
      void (await host.order({ do: 'sound', output: given.text('output') })),
  },
  {
    ...base,
    id: 'device',
    name: 'Connect Bluetooth Device',
    glyph: 'bluetooth',
    hue: 'blue',
    line: '{to} {device}',
    about: 'Connects headphones or another device, or lets them go.',
    params: [
      {
        id: 'to',
        name: 'Operation',
        kind: 'choice',
        choices: [
          ['on', 'Connect'],
          ['off', 'Disconnect'],
        ],
        initial: 'on',
      },
      { id: 'device', name: 'Device', kind: 'from', source: 'devices' },
    ],
    run: async (given, { host }) =>
      void (await host.order({
        do: 'device',
        device: given.text('device'),
        on: given.choice('to') === 'on',
      })),
  },
  {
    ...base,
    id: 'battery',
    name: 'Get Battery Level',
    glyph: 'battery',
    hue: 'green',
    line: 'Get the battery level',
    about: 'Tells how full the battery is, in percent.',
    gives: 'Battery Level',
    params: [],
    run: async (_given, { host }) => [Math.round(Number(await host.order({ do: 'battery' })))],
  },
  {
    ...base,
    id: 'voiceover',
    name: 'Set VoiceOver',
    glyph: 'voice',
    hue: 'violet',
    line: 'Turn VoiceOver {to}',
    about: 'Turns the screen reader on or off.',
    params: [{ id: 'to', name: 'VoiceOver', kind: 'choice', choices: SWITCHES, initial: 'toggle' }],
    run: async (given, { host }) =>
      void (await host.order({ do: 'voiceover', to: switchOf(given.choice('to')) })),
  },
  {
    ...base,
    id: 'announce',
    name: 'Speak with VoiceOver',
    glyph: 'voice',
    hue: 'violet',
    line: 'Let VoiceOver say {text}',
    about: 'VoiceOver says the text and shows it in the caption panel. It has to be on.',
    params: [{ id: 'text', name: 'Text', kind: 'flow' }],
    run: async (given, { host }) => {
      const text = given.text('text').trim();
      if (text !== '') await host.order({ do: 'announce', text });
    },
  },
  {
    ...base,
    id: 'speak',
    name: 'Speak Text',
    glyph: 'voice',
    hue: 'violet',
    line: 'Speak {text}',
    about: 'Reads a text aloud.',
    params: [{ id: 'text', name: 'Text', kind: 'flow' }],
    run: async (given, { host, signal, locale }) => {
      const text = given.text('text');
      if (!host.speak) throw new Trouble('There is no voice on this computer.');
      if (text !== '') await host.speak(text, locale, signal);
    },
  },
];
