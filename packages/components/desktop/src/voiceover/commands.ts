/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Message } from '../locale/messages.js';

/** What the reader can be told to do. */
export type Command =
  | 'next'
  | 'previous'
  | 'enter'
  | 'leave'
  | 'more'
  | 'less'
  | 'first'
  | 'last'
  | 'press'
  | 'read'
  | 'read-all'
  | 'spell'
  | 'stop'
  | 'where'
  | 'window'
  | 'time'
  | 'next-area'
  | 'menubar'
  | 'dock'
  | 'desktop'
  | 'rotor'
  | 'rotor-next'
  | 'rotor-previous'
  | 'commands'
  | 'mute'
  | 'faster'
  | 'slower'
  | 'quick'
  | 'curtain'
  | 'caption'
  | 'braille'
  | 'off';

export interface CommandInfo {
  readonly id: Command;
  readonly label: Message;
  /** With Control and Option; Shift where it is said. */
  readonly keys: readonly string[];
}

export const COMMANDS: readonly CommandInfo[] = [
  { id: 'next', label: 'Next Item', keys: ['right'] },
  { id: 'previous', label: 'Previous Item', keys: ['left'] },
  { id: 'press', label: 'Press Item', keys: ['space'] },
  { id: 'enter', label: 'Enter Group', keys: ['shift-down'] },
  { id: 'leave', label: 'Leave Group', keys: ['shift-up'] },
  { id: 'more', label: 'Increase Value', keys: ['up'] },
  { id: 'less', label: 'Decrease Value', keys: ['down'] },
  { id: 'first', label: 'First Item', keys: ['home', 'shift-left'] },
  { id: 'last', label: 'Last Item', keys: ['end', 'shift-right'] },
  { id: 'read', label: 'Read Item', keys: ['f3'] },
  { id: 'spell', label: 'Spell Item', keys: ['s'] },
  { id: 'read-all', label: 'Read Everything From Here', keys: ['a'] },
  { id: 'stop', label: 'Stop Speaking', keys: ['escape'] },
  { id: 'where', label: 'Tell Where I Am', keys: ['i'] },
  { id: 'window', label: 'Tell Window Title', keys: ['f2'] },
  { id: 'time', label: 'Tell Time', keys: ['t'] },
  { id: 'next-area', label: 'Next Area', keys: ['f6', 'o'] },
  { id: 'menubar', label: 'Go to Menu Bar', keys: ['m'] },
  { id: 'dock', label: 'Go to Dock', keys: ['d'] },
  { id: 'desktop', label: 'Go to Desktop', keys: ['shift-d'] },
  { id: 'rotor', label: 'Open Rotor', keys: ['u'] },
  { id: 'commands', label: 'Open Commands Menu', keys: ['h'] },
  { id: 'mute', label: 'Mute or Unmute Speech', keys: ['shift-s'] },
  { id: 'faster', label: 'Speak Faster', keys: ['super-up'] },
  { id: 'slower', label: 'Speak Slower', keys: ['super-down'] },
  { id: 'quick', label: 'Turn Quick Nav On or Off', keys: ['q'] },
  { id: 'caption', label: 'Show or Hide Caption Panel', keys: ['super-f10'] },
  { id: 'braille', label: 'Show or Hide Braille Panel', keys: ['super-f11'] },
  { id: 'curtain', label: 'Turn Screen Curtain On or Off', keys: ['shift-f11'] },
  { id: 'off', label: 'Turn VoiceOver Off', keys: ['f5'] },
];

/** Arrows alone, while Quick Nav is on and nothing is being written. */
const QUICK: Readonly<Record<string, Command>> = {
  left: 'previous',
  right: 'next',
  up: 'rotor-previous',
  down: 'rotor-next',
  enter: 'press',
};
/** While a list of the reader is open, it has the plain keys. */
const LIST: Readonly<Record<string, string>> = {
  left: 'list:left',
  right: 'list:right',
  up: 'list:up',
  down: 'list:down',
  home: 'list:first',
  end: 'list:last',
  enter: 'list:go',
  space: 'list:go',
  escape: 'list:close',
};
const MODIFIERS = ['ctrl', 'alt', 'shift', 'super'];

/** As the compositor names it, with its modifiers in their order. */
function chord(keys: string): string {
  const parts = ['ctrl', 'alt', ...keys.split('-')];
  const key = parts.pop() ?? '';
  return [...MODIFIERS.filter((one) => parts.includes(one)), key].join('-');
}

export interface KeyWishes {
  readonly quick: boolean;
  readonly writing: boolean;
  readonly list: boolean;
  /** The letters of the person, with what they stand for. */
  readonly own: readonly { readonly key: string; readonly does: string }[];
}

/** What each key does now. */
export function keysFor({ quick, writing, list, own }: KeyWishes): ReadonlyMap<string, string> {
  const keys = new Map<string, string>();
  for (const { id, keys: names } of COMMANDS) for (const name of names) keys.set(chord(name), id);
  for (const { key, does } of own) if (key !== '') keys.set(`alt-${key}`, does);
  if (quick && !writing) for (const [key, id] of Object.entries(QUICK)) keys.set(key, id);
  if (list) for (const [key, id] of Object.entries(LIST)) keys.set(key, id);
  return keys;
}

const SIGNS: Readonly<Record<string, string>> = {
  ctrl: '⌃',
  alt: '⌥',
  shift: '⇧',
  super: '⌘',
  left: '←',
  right: '→',
  up: '↑',
  down: '↓',
  escape: '⎋',
  home: '↖',
  end: '↘',
};
/** `⌃⌥→`; `space` is the word for that key. */
export const keyLabel = (keys: string, space: string): string =>
  chord(keys)
    .split('-')
    .map((part) => SIGNS[part] ?? (part === 'space' ? space : part.toUpperCase()))
    .join('');

export const isCommand = (id: string): id is Command =>
  id === 'rotor-next' || id === 'rotor-previous' || COMMANDS.some((one) => one.id === id);
