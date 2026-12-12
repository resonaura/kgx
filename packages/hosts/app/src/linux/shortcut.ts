/* SPDX-License-Identifier: Apache-2.0. */

// Electron accelerators as DBusMenu shortcuts, which global menu bars show: modifiers by their
// DBusMenu names, the key by its GDK keysym name.

const MODIFIERS: Readonly<Record<string, string>> = {
  cmdorctrl: 'Control',
  commandorcontrol: 'Control',
  ctrl: 'Control',
  control: 'Control',
  alt: 'Alt',
  option: 'Alt',
  shift: 'Shift',
  super: 'Super',
  meta: 'Super',
  cmd: 'Super',
  command: 'Super',
};

const KEYS: Readonly<Record<string, string>> = {
  plus: 'plus',
  space: 'space',
  tab: 'Tab',
  backspace: 'BackSpace',
  delete: 'Delete',
  insert: 'Insert',
  return: 'Return',
  enter: 'Return',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  home: 'Home',
  end: 'End',
  pageup: 'Page_Up',
  pagedown: 'Page_Down',
  escape: 'Escape',
  esc: 'Escape',
  ',': 'comma',
  '.': 'period',
  '/': 'slash',
  ';': 'semicolon',
  "'": 'apostrophe',
  '[': 'bracketleft',
  ']': 'bracketright',
  '\\': 'backslash',
  '-': 'minus',
  '=': 'equal',
  '`': 'grave',
};

/** The shortcuts Electron gives these roles on Linux when the menu names none. */
const ROLE_SHORTCUTS: Readonly<Record<string, string>> = {
  undo: 'CmdOrCtrl+Z',
  redo: 'Shift+CmdOrCtrl+Z',
  cut: 'CmdOrCtrl+X',
  copy: 'CmdOrCtrl+C',
  paste: 'CmdOrCtrl+V',
  selectall: 'CmdOrCtrl+A',
  quit: 'CmdOrCtrl+Q',
  close: 'CmdOrCtrl+W',
  minimize: 'CmdOrCtrl+M',
  togglefullscreen: 'F11',
};

/** `CmdOrCtrl+Shift+N` → `['Control', 'Shift', 'n']`; undefined for what a menu cannot show. */
export function dbusShortcut(accelerator: string): string[] | undefined {
  const parts = accelerator.split('+');
  const key = parts.at(-1)?.toLowerCase() ?? '';
  const modifiers = parts.slice(0, -1).map((part) => MODIFIERS[part.toLowerCase()]);
  if (modifiers.some((modifier) => modifier === undefined)) return undefined;
  let name: string | undefined;
  if (/^[a-z0-9]$/.test(key)) name = key;
  else if (/^f([1-9]|1[0-9]|2[0-4])$/.test(key)) name = key.toUpperCase();
  else name = Object.hasOwn(KEYS, key) ? KEYS[key] : undefined;
  if (!name) return undefined;
  return [...new Set(modifiers.filter((modifier) => modifier !== undefined)), name];
}

/** A role's shortcut as Electron binds it on Linux. */
export function roleShortcut(role: string): string[] | undefined {
  const name = role.toLowerCase();
  return Object.hasOwn(ROLE_SHORTCUTS, name) ? dbusShortcut(ROLE_SHORTCUTS[name] ?? '') : undefined;
}
