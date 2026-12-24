/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FakeCompositor } from '@kgx/spaces/fake';
import { keysOf } from '../core/keys.js';

/** Keys whose letter changes with Alt on some keyboards, by the place of the key. */
const PLACES: Readonly<Record<string, string>> = {
  Backquote: '`',
  BracketLeft: '[',
  BracketRight: ']',
  Space: 'space',
};
const placeOf = (code: string): string | undefined =>
  PLACES[code] ?? (/^Key[A-Z]$/.test(code) ? code.slice(3).toLowerCase() : undefined);

/**
 * Brings the keys of a page to the shell as a compositor does, while the keyboard is in `root`.
 * The system or the browser keeps some of them, such as Command-Tab, for itself.
 */
export function bindKeyboard(root: HTMLElement, compositor: FakeCompositor): () => void {
  const down = (event: KeyboardEvent): void => {
    const plain = keysOf(event);
    const held = event.altKey || event.metaKey ? placeOf(event.code) : undefined;
    const byPlace = held === undefined ? plain : [...plain.split('-').slice(0, -1), held].join('-');
    if (!compositor.press(plain) && !(byPlace !== plain && compositor.press(byPlace))) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const up = (event: KeyboardEvent): void => {
    if (event.key === 'Alt' || event.key === 'Meta') compositor.release();
  };
  root.addEventListener('keydown', down, true);
  root.addEventListener('keyup', up, true);
  return () => {
    root.removeEventListener('keydown', down, true);
    root.removeEventListener('keyup', up, true);
  };
}

/** Other keys for what a page never gets on the computer it runs on. */
export const PAGE_KEYS: Readonly<Record<string, readonly string[]>> = {
  search: ['super-space', 'alt-space', 'super-k'],
  overview: ['ctrl-up', 'f3'],
  'space-left': ['ctrl-left', 'ctrl-alt-left'],
  'space-right': ['ctrl-right', 'ctrl-alt-right'],
  close: ['super-w', 'alt-w'],
  quit: ['super-q', 'alt-q'],
  minimize: ['super-m', 'alt-m'],
  hide: ['super-h', 'alt-h'],
  'show-desktop': ['f11', 'alt-d'],
};
