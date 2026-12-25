/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppMenuEntry } from '@kgx/app';
import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';

const SIGNS: Readonly<Record<string, string>> = {
  cmdorctrl: '⌘',
  commandorcontrol: '⌘',
  cmd: '⌘',
  command: '⌘',
  super: '⌘',
  ctrl: '⌃',
  control: '⌃',
  alt: '⌥',
  option: '⌥',
  shift: '⇧',
};
const ORDER = '⌃⌥⇧⌘';
/** Keys that have a sign, by the name they have in an accelerator. */
export const KEYS: Readonly<Record<string, string>> = {
  Backspace: '⌫',
  Delete: '⌦',
  Tab: '⇥',
  Return: '↩',
  Escape: '⎋',
  Up: '↑',
  Down: '↓',
  Left: '←',
  Right: '→',
  Plus: '+',
  '-': '−',
};

/** `CmdOrCtrl+Shift+N` as the menus of the shell show it. */
export function keysOf(accelerator: string): string {
  // The last key may be a plus itself: `Ctrl++`.
  const parts = accelerator.split(/\+(?!$)/);
  const key = parts.pop() ?? '';
  const signs = parts.map((part) => SIGNS[part.toLowerCase()] ?? '');
  const held = signs.toSorted((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).join('');
  return held + (KEYS[key] ?? (key.length === 1 ? key.toUpperCase() : key));
}

/** The standard items (quit, close, …) are left out: the shell has them in menus of its own. */
const entries = (
  items: readonly AppMenuEntry[],
  select: (id: string) => void,
): readonly MenuEntry[] =>
  items.flatMap((item): readonly MenuEntry[] => {
    switch (item.type) {
      case 'separator':
        return ['separator'];
      case 'role':
        return [];
      case 'submenu':
        return [
          {
            label: item.label,
            disabled: item.enabled === false,
            submenu: entries(item.items, select),
          },
        ];
      default:
        return [
          {
            label: item.label,
            disabled: item.enabled === false,
            ...(item.accelerator === undefined ? {} : { shortcut: keysOf(item.accelerator) }),
            ...(item.checked === undefined ? {} : { checked: item.checked }),
            onSelect: () => select(item.id),
          },
        ];
    }
  });

/** The menus that a program has told of itself, for the bar of the shell. */
export const barMenus = (
  menus: readonly AppMenuEntry[],
  select: (id: string) => void,
): readonly BarMenu[] =>
  menus.flatMap((menu, at) =>
    menu.type === 'submenu'
      ? [{ id: `program-${at}`, label: menu.label, items: entries(menu.items, select) }]
      : [],
  );
