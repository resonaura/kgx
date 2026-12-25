/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ReactNode } from 'react';
import { MENU_LIMITS, type AppHost, type AppMenuEntry } from '@kgx/app';
import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import { KEYS } from '../apps/menus.js';

const WORDS: Readonly<Record<string, string>> = {
  '⌘': 'CmdOrCtrl',
  '⇧': 'Shift',
  '⌥': 'Alt',
  '⌃': 'Ctrl',
};

/** `⇧⌘N` as it is told to the shell: `Shift+CmdOrCtrl+N`. */
export function acceleratorOf(shortcut: string): string {
  const signs = /^[⌘⇧⌥⌃]*/u.exec(shortcut)?.[0] ?? '';
  const key = shortcut.slice(signs.length);
  const name = Object.keys(KEYS).find((one) => KEYS[one] === key) ?? key;
  return [...[...signs].map((sign) => WORDS[sign] ?? ''), name].join('+');
}

/** A menu of another process has words and no elements. */
const words = (label: ReactNode): string =>
  (typeof label === 'string' || typeof label === 'number' ? String(label) : '')
    .slice(0, MENU_LIMITS.text)
    // A note without a name is an item all the same, and an item has to have words.
    .trim() || '—';

/** Tells the shell of the menus of a program, again after every change, and does what is chosen. */
export function shareMenus(
  service: AppHost['applicationMenu'],
  read: () => readonly BarMenu[],
  follow: readonly ((listener: () => void) => () => void)[],
  report: (error: unknown) => void,
): () => void {
  // Not every desktop has a place for menus. Their keys are gone there too.
  if (!service.support.supported) return () => undefined;
  let actions = new Map<string, () => void>();
  let told = '';
  let waits = false;
  const plain = (
    entries: readonly MenuEntry[],
    place: string,
    found: Map<string, () => void>,
  ): readonly AppMenuEntry[] =>
    entries.slice(0, MENU_LIMITS.items).map((entry, at): AppMenuEntry => {
      const id = `${place}.${at}`;
      // The shell draws its own menus, and what a program would draw in them stays out.
      if (entry === 'separator' || entry.type === 'separator' || entry.type === 'custom')
        return { type: 'separator' };
      if (entry.type === 'label') return { id, label: words(entry.label), enabled: false };
      const { disabled, submenu, shortcut, checked, onSelect } = entry;
      const label = words(entry.label);
      const enabled = disabled !== true;
      if (submenu) return { type: 'submenu', label, enabled, items: plain(submenu, id, found) };
      if (onSelect) found.set(id, onSelect);
      const keys = shortcut === undefined ? '' : acceleratorOf(shortcut);
      // A key without a name in the contract is not shown. The menu does not go for it.
      const accelerator = /^[\x21-\x7e]+$/.test(keys) ? { accelerator: keys } : {};
      return { id, label, enabled, ...accelerator, ...(checked === undefined ? {} : { checked }) };
    });
  const tell = (): void => {
    waits = false;
    const found = new Map<string, () => void>();
    const menus = read().map(({ id, label, items }): AppMenuEntry => {
      return { type: 'submenu', label, items: plain(items, id, found) };
    });
    actions = found;
    const text = JSON.stringify(menus);
    if (text === told) return;
    told = text;
    service.set(menus).catch(report);
  };
  // Many changes come at once while a person writes.
  const changed = (): void => {
    if (waits) return;
    waits = true;
    queueMicrotask(tell);
  };
  tell();
  const stops = [
    ...follow.map((subscribe) => subscribe(changed)),
    service.onSelect((id) => actions.get(id)?.()),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
