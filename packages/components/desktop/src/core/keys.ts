/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { HostKeyEvent } from '@kgx/host';
import { detectKeyStyle, type KeyStyle, type MenuEntry } from '@kgx/ui';
import type { DesktopShell } from './shell.js';
import { changeSource } from './sources.js';
import { keyStyle, type Wishes } from './wishes.js';

const MODIFIERS = ['ctrl', 'alt', 'shift', 'super'] as const;
type Modifier = (typeof MODIFIERS)[number];

/**
 * Super is the main modifier, and Ctrl-Super the one that arranges windows. A command may have
 * several keys.
 */
export const KEYS: Readonly<Record<string, readonly string[]>> = {
  lock: ['ctrl-super-q', 'super-l', 'alt-l', 'xf86screensaver'],
  overview: ['ctrl-up', 'xf86launcha'],
  'app-windows': ['ctrl-down'],
  'space-left': ['ctrl-left'],
  'space-right': ['ctrl-right'],
  'show-desktop': ['f11'],
  launchpad: ['f4', 'xf86launchb'],
  search: ['super-space', 'xf86search'],
  'emoji-picker': ['ctrl-super-space'],
  'new-window': ['super-n'],
  'another-window': ['alt-super-n'],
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
  left: ['ctrl-super-left', 'ctrl-alt-left'],
  right: ['ctrl-super-right', 'ctrl-alt-right'],
  top: ['ctrl-super-up', 'ctrl-alt-up'],
  bottom: ['ctrl-super-down', 'ctrl-alt-down'],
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
  'louder-fine': ['alt-shift-audiovolumeup', 'alt-shift-xf86audioraisevolume'],
  'quieter-fine': ['alt-shift-audiovolumedown', 'alt-shift-xf86audiolowervolume'],
  mute: ['audiovolumemute', 'xf86audiomute'],
  brighter: ['brightnessup', 'xf86monbrightnessup'],
  dimmer: ['brightnessdown', 'xf86monbrightnessdown'],
  'brighter-fine': ['alt-shift-brightnessup', 'alt-shift-xf86monbrightnessup'],
  'dimmer-fine': ['alt-shift-brightnessdown', 'alt-shift-xf86monbrightnessdown'],
  'kbd-brighter': ['xf86kbdbrightnessup'],
  'kbd-dimmer': ['xf86kbdbrightnessdown'],
  'kbd-brighter-fine': ['alt-shift-xf86kbdbrightnessup'],
  'kbd-dimmer-fine': ['alt-shift-xf86kbdbrightnessdown'],
  'media-play': ['mediaplaypause', 'xf86audioplay', 'xf86audiopause'],
  'media-next': ['mediatracknext', 'xf86audionext'],
  'media-prev': ['mediatrackprevious', 'xf86audioprev'],
  'fn-press': ['xf86fn'],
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

/** What people with a Ctrl/PC keyboard press; avoids stealing Ctrl+Arrow word navigation. */
const CONTROL_KEYS: Readonly<Record<string, readonly string[]>> = {
  lock: ['super-l', 'ctrl-alt-l', 'ctrl-super-q', 'xf86screensaver'],
  overview: ['f3', 'xf86launcha', 'ctrl-alt-home'],
  'app-windows': ['ctrl-alt-end'],
  'space-left': ['ctrl-super-pageup', 'super-pageup'],
  'space-right': ['ctrl-super-pagedown', 'super-pagedown'],
  'switch-app': ['alt-tab', 'super-tab'],
  'switch-app-back': ['alt-shift-tab', 'shift-super-tab'],
  'next-window': ['alt-`', 'super-`'],
  'previous-window': ['alt-shift-`', 'shift-super-`'],
  'emoji-picker': ['super-.', 'ctrl-super-space'],
  'clipboard-history': ['super-v', 'shift-super-v'],
  close: ['alt-f4', 'super-w'],
  search: ['super-space', 'alt-space', 'alt-f2', 'xf86search'],
  launchpad: ['super-a', 'f4', 'alt-f1', 'xf86launchb'],
  'show-desktop': ['super-d', 'f11'],
  left: ['ctrl-super-left', 'ctrl-alt-left', 'super-left'],
  right: ['ctrl-super-right', 'ctrl-alt-right', 'super-right'],
  fill: ['ctrl-shift-super-f', 'super-up'],
  back: ['ctrl-super-r', 'super-down'],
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
  constructor(
    changed: Readonly<Record<string, readonly string[]>> = {},
    readonly style: KeyStyle = 'command',
  ) {
    this.keys = { ...KEYS, ...(style === 'control' ? CONTROL_KEYS : {}), ...changed };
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
    if (this.style === 'control') {
      const names = { ctrl: 'Ctrl', alt: 'Alt', shift: 'Shift', super: 'Super' } as const;
      const words = [...MODIFIERS].filter((modifier) => parts.includes(modifier));
      return [
        ...words.map((modifier) => names[modifier]),
        key.charAt(0).toUpperCase() + key.slice(1),
      ].join('+');
    }
    const signs = { ctrl: '⌃', alt: '⌥', shift: '⇧', super: '⌘' } as const;
    const arrows: Readonly<Record<string, string>> = {
      left: '←',
      right: '→',
      up: '↑',
      down: '↓',
      space: 'Space',
      tab: '⇥',
      escape: '⎋',
    };
    const held = MODIFIERS.filter((modifier) => parts.includes(modifier));
    return held.map((modifier) => signs[modifier]).join('') + (arrows[key] ?? key.toUpperCase());
  }
}

/** What differs from `KEYS`: the keys of the keyboard, then those that the person has set. */
export const changedKeys = (
  wishes: Pick<Wishes, 'keys' | 'keyboard'>,
): Readonly<Record<string, readonly string[]>> => ({
  ...((keyStyle(wishes) ?? detectKeyStyle()) === 'control' ? CONTROL_KEYS : {}),
  ...wishes.keys,
});

/** The keys as the person has set them, on the keyboard that they have. */
export const keyMap = (wishes: Pick<Wishes, 'keys' | 'keyboard'>): KeyMap =>
  new KeyMap(wishes.keys, keyStyle(wishes) ?? detectKeyStyle());

/** What the menus show and the compositor keeps: the keys of the shortcuts, then the others. */
export const shownKeys = (
  { keys, keyboard }: Pick<Wishes, 'keys' | 'keyboard'>,
  shortcuts: { readonly toLegacyKeyOverrides: () => Readonly<Record<string, readonly string[]>> },
): KeyMap => keyMap({ keys: { ...keys, ...shortcuts.toLegacyKeyOverrides() }, keyboard });

/** Signs of a menu, from the Mac: `⌥⌘F` is `alt-super-f`. */
const SIGNS: Readonly<Record<string, Modifier>> = {
  '⌃': 'ctrl',
  '⌥': 'alt',
  '⇧': 'shift',
  '⌘': 'super',
};
function keysOfMenu(shortcut: string, style: KeyStyle = 'command'): string | null {
  const signs = /^[⌃⌥⇧⌘]*/u.exec(shortcut)?.[0] ?? '';
  const rawHeld = [...signs];
  const held =
    style === 'control'
      ? [
          rawHeld.includes('⌘') && rawHeld.includes('⌃') ? 'super' : null,
          rawHeld.includes('⌘') || rawHeld.includes('⌃') ? 'ctrl' : null,
          rawHeld.includes('⌥') ? 'alt' : null,
          rawHeld.includes('⇧') ? 'shift' : null,
        ].filter((m): m is Modifier => m !== null)
      : rawHeld.map((sign) => SIGNS[sign]);
  return readKeys([...held, shortcut.slice(signs.length)].join('-'));
}

/** What the menus of the program in front do with these keys. */
function menuAction(
  shell: DesktopShell,
  app: string,
  keys: string,
  but?: string,
): (() => void) | undefined {
  const window = shell.state().desktop.focused ?? undefined;
  const style = shell.keyMap.style;
  const find = (items: readonly MenuEntry[]): (() => void) | undefined => {
    for (const item of items) {
      if (typeof item !== 'object') continue;
      if ('submenu' in item && item.submenu) {
        const inside = find(item.submenu);
        if (inside) return inside;
      }
      if (!('onSelect' in item) || !item.onSelect || !item.shortcut) continue;
      if (item.disabled || item.label === but) continue;
      if (keysOfMenu(item.shortcut, style) === keys) return item.onSelect;
    }
    return undefined;
  };
  for (const { items } of shell.ports.apps.menus?.(app, window) ?? []) {
    const action = find(items);
    if (action) return action;
  }
  return undefined;
}

/** Commands that arrange windows; a program with these keys in its menus has them for itself. */
const YIELDS = /^(?:tile|float|fill|center|back)$|^(?:focus|move|resize):/;
/** A second way to lock the screen, which many programs have for something else; the first one stays. */
const SECOND_LOCK = 'super-l';

/** Lets the program in front do what its menus have for the keys. Tells whether it did. */
export function yieldToMenus(shell: DesktopShell, app: string | undefined, keys: string): boolean {
  const command = shell.keyMap.command(keys);
  if (app === undefined || command === undefined) return false;
  if (!YIELDS.test(command) && !(command === 'lock' && keys === SECOND_LOCK)) return false;
  const action = menuAction(shell, app, keys);
  action?.();
  return action !== undefined;
}

/**
 * What the program in front makes when it is asked for something new, as a note or a letter; another
 * window where it makes nothing, or where only a window is wanted.
 */
export function makeNew(shell: DesktopShell, app: string | undefined, anything: boolean): void {
  if (app === undefined) return;
  const key = shell.keyMap.style === 'control' ? 'ctrl-n' : 'super-n';
  const make = anything ? menuAction(shell, app, key, 'New Window') : undefined;
  if (make) make();
  else shell.launch(app);
}

/** Handles hardware volume, brightness, keyboard backlight, and media transport keys. */
export function runHardwareKey(shell: DesktopShell, name: string): boolean {
  switch (name) {
    case 'louder':
    case 'quieter':
    case 'louder-fine':
    case 'quieter-fine': {
      const fine = name.endsWith('-fine');
      shell.stepLevel('volume', (name.startsWith('louder') ? 1 : -1) * (fine ? 2 : 6));
      return true;
    }
    case 'mute': {
      const { sound } = shell.ports;
      sound.mute(!sound.state().muted);
      shell.stepLevel('volume', 0);
      return true;
    }
    case 'brighter':
    case 'dimmer':
    case 'brighter-fine':
    case 'dimmer-fine': {
      const fine = name.endsWith('-fine');
      shell.stepLevel('brightness', (name.startsWith('brighter') ? 1 : -1) * (fine ? 2 : 6));
      return true;
    }
    case 'kbd-brighter':
    case 'kbd-dimmer':
    case 'kbd-brighter-fine':
    case 'kbd-dimmer-fine': {
      const fine = name.endsWith('-fine');
      shell.stepLevel(
        'keyboard-brightness',
        (name.startsWith('kbd-brighter') ? 1 : -1) * (fine ? 2 : 6),
      );
      return true;
    }
    case 'media-play':
      shell.ports.mediaControl?.playPause();
      return true;
    case 'media-next':
      shell.ports.mediaControl?.next();
      return true;
    case 'media-prev':
      shell.ports.mediaControl?.previous();
      return true;
    case 'fn-press': {
      const action = shell.state().wishes.fnKeyAction;
      if (action === 'input-source') changeSource(shell.ports.input, 'next');
      else if (action === 'emoji') shell.command('emoji-picker');
      return true;
    }
    default:
      return false;
  }
}
