/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';

const MODIFIERS = ['ctrl', 'alt', 'shift', 'super'] as const;
type Modifier = (typeof MODIFIERS)[number];

/**
 * The keys of a Mac, with Super in the place of Command; Fn-Control, which other keyboards do not
 * have, is Ctrl-Super. A command may have several.
 */
export const KEYS: Readonly<Record<string, readonly string[]>> = {
  overview: ['ctrl-up'],
  'app-windows': ['ctrl-down'],
  'space-left': ['ctrl-left'],
  'space-right': ['ctrl-right'],
  'show-desktop': ['f11'],
  launchpad: ['f4'],
  search: ['super-space'],
  'switch-app': ['super-tab', 'alt-tab'],
  'switch-app-back': ['shift-super-tab', 'alt-shift-tab'],
  'next-window': ['super-`', 'alt-`'],
  'previous-window': ['shift-super-`', 'alt-shift-`'],
  minimize: ['super-m'],
  hide: ['super-h'],
  'hide-others': ['alt-super-h'],
  close: ['super-w'],
  quit: ['super-q'],
  'full-screen': ['ctrl-super-f'],
  fill: ['ctrl-shift-super-f'],
  center: ['ctrl-super-c'],
  back: ['ctrl-super-r'],
  left: ['ctrl-super-left'],
  right: ['ctrl-super-right'],
  top: ['ctrl-super-up'],
  bottom: ['ctrl-super-down'],
  'left-right': ['ctrl-shift-super-left'],
  'right-left': ['ctrl-shift-super-right'],
  'top-bottom': ['ctrl-shift-super-up'],
  'bottom-top': ['ctrl-shift-super-down'],
  'left-quarters': ['ctrl-alt-shift-super-left'],
  'right-quarters': ['ctrl-alt-shift-super-right'],
  'top-quarters': ['ctrl-alt-shift-super-up'],
  'bottom-quarters': ['ctrl-alt-shift-super-down'],
  'window-space-left': ['ctrl-alt-super-left'],
  'window-space-right': ['ctrl-alt-super-right'],
  louder: ['audiovolumeup', 'xf86audioraisevolume'],
  quieter: ['audiovolumedown', 'xf86audiolowervolume'],
  mute: ['audiovolumemute', 'xf86audiomute'],
  brighter: ['brightnessup', 'xf86monbrightnessup'],
  dimmer: ['brightnessdown', 'xf86monbrightnessdown'],
  tile: ['alt-super-t'],
  float: ['alt-super-f'],
  'focus:left': ['alt-super-left'],
  'focus:right': ['alt-super-right'],
  'focus:up': ['alt-super-up'],
  'focus:down': ['alt-super-down'],
  'move:left': ['alt-shift-super-left'],
  'move:right': ['alt-shift-super-right'],
  'move:up': ['alt-shift-super-up'],
  'move:down': ['alt-shift-super-down'],
  'resize:left': ['alt-super-['],
  'resize:right': ['alt-super-]'],
};

/** The modifiers in the order of `MODIFIERS`, then the key; `null` for what names no key. */
export function readKeys(name: string): string | null {
  const parts = name.toLowerCase().split('-');
  const key = parts.pop();
  if (!key) return null;
  const held = parts.map((part) => (part === 'cmd' || part === 'win' ? 'super' : part));
  if (!held.every((part): part is Modifier => MODIFIERS.some((known) => known === part))) {
    return null;
  }
  return [...MODIFIERS.filter((modifier) => held.includes(modifier)), key].join('-');
}

const NAMES: Readonly<Record<string, string>> = {
  ' ': 'space',
  arrowleft: 'left',
  arrowright: 'right',
  arrowup: 'up',
  arrowdown: 'down',
  '~': '`',
  '{': '[',
  '}': ']',
};

/** The name of the keys of an event, as the compositor names them. */
export function keysOf(event: HostKeyEvent): string {
  const key = event.key.toLowerCase();
  return [
    event.ctrlKey && 'ctrl',
    event.altKey && 'alt',
    event.shiftKey && 'shift',
    event.metaKey && 'super',
    NAMES[key] ?? key,
  ]
    .filter(Boolean)
    .join('-');
}

export class KeyMap {
  private readonly commands = new Map<string, string>();
  private readonly keys: Readonly<Record<string, readonly string[]>>;

  /** `changed` has the keys of the person; an empty list takes those of a command away. */
  constructor(changed: Readonly<Record<string, readonly string[]>> = {}) {
    this.keys = { ...KEYS, ...changed };
    for (const [command, names] of Object.entries(this.keys)) {
      for (const name of names) {
        const keys = readKeys(name);
        if (keys !== null) this.commands.set(keys, command);
      }
    }
  }

  /** What a compositor has to keep for the shell. */
  get all(): readonly string[] {
    return [...this.commands.keys()];
  }

  command(keys: string): string | undefined {
    return this.commands.get(readKeys(keys) ?? '');
  }

  /** The first keys of a command, as a menu shows them. */
  label(command: string): string | undefined {
    const [first] = this.keys[command] ?? [];
    const keys = first === undefined ? null : readKeys(first);
    if (keys === null) return undefined;
    const parts = keys.split('-');
    const key = parts.pop() ?? '';
    const signs = { ctrl: '⌃', alt: '⌥', shift: '⇧', super: '⌘' } as const;
    const arrows: Readonly<Record<string, string>> = {
      left: '←',
      right: '→',
      up: '↑',
      down: '↓',
      space: 'Space',
      tab: '⇥',
    };
    const held = MODIFIERS.filter((modifier) => parts.includes(modifier));
    return held.map((modifier) => signs[modifier]).join('') + (arrows[key] ?? key.toUpperCase());
  }
}
