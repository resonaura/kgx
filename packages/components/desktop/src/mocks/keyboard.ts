/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FakeCompositor } from '@kgx/spaces/fake';
import { bindTouch } from '../gestures/touch.js';
import { keysOf } from '../core/keys.js';

/** Keys whose letter changes with Alt on some keyboards, by the place of the key. */
const PLACES: Readonly<Record<string, string>> = {
  Backquote: '`',
  BracketLeft: '[',
  BracketRight: ']',
  Space: 'space',
  Escape: 'escape',
};
const placeOf = (code: string): string | undefined =>
  PLACES[code] ??
  (/^Digit[0-9]$/.test(code)
    ? code.slice(5)
    : /^Key[A-Z]$/.test(code)
      ? code.slice(3).toLowerCase()
      : undefined);

/**
 * Brings the keys of a page to the shell as a compositor does, while the keyboard is in `root`.
 * The system or the browser keeps some of them, such as Command-Tab, for itself.
 */
export function bindKeyboard(
  root: HTMLElement,
  compositor: FakeCompositor,
  enabled: () => boolean = () => true,
): () => void {
  const touch = bindTouch(root, compositor.gesture, enabled);
  let owner: string | undefined;
  const cancel = () => {
    if (owner) compositor.press('escape');
    owner = undefined;
  };
  const down = (event: KeyboardEvent): void => {
    if (!enabled()) return;
    const plain = keysOf(event);
    const held =
      event.altKey || event.metaKey || event.shiftKey || event.ctrlKey
        ? placeOf(event.code)
        : undefined;
    const byPlace = held === undefined ? plain : [...plain.split('-').slice(0, -1), held].join('-');
    if (!compositor.press(plain) && !(byPlace !== plain && compositor.press(byPlace))) return;
    if (event.key === 'Tab')
      owner = event.metaKey ? 'Meta' : event.altKey ? 'Alt' : event.ctrlKey ? 'Control' : owner;
    if (event.key === 'Escape' || event.key === 'Enter') owner = undefined;
    event.preventDefault();
    event.stopPropagation();
  };
  const up = (event: KeyboardEvent): void => {
    if (!enabled()) return;
    if (
      owner
        ? event.key === owner
        : event.key === 'Meta' || event.key === 'Alt' || event.key === 'Control'
    ) {
      owner = undefined;
      compositor.release();
    }
  };
  const page = root.ownerDocument;
  const win = page.defaultView;
  /** Whether the person was here last, and not in another part of the page. */
  let here: boolean | undefined;
  const seen = ({ target }: Event): void => {
    if (target !== page.body && target instanceof Node) here = root.contains(target);
  };
  // What had the keyboard may be gone, as a search that has opened a program. Then nothing in the
  // page has it, and the keys would be lost until the next click.
  const lost = (event: KeyboardEvent): void => {
    if (event.target !== page.body) return;
    here ??= root.clientWidth >= (win?.innerWidth ?? Infinity);
    if (here) down(event);
  };
  if (root !== page.body) page.addEventListener('keydown', lost, true);
  page.addEventListener('pointerdown', seen, true);
  page.addEventListener('focusin', seen, true);
  win?.addEventListener('blur', cancel);
  root.addEventListener('keydown', down, true);
  win?.addEventListener('keyup', up, true);
  return () => {
    root.removeEventListener('keydown', down, true);
    page.removeEventListener('keydown', lost, true);
    page.removeEventListener('pointerdown', seen, true);
    page.removeEventListener('focusin', seen, true);
    win?.removeEventListener('keyup', up, true);
    win?.removeEventListener('blur', cancel);
    touch();
  };
}

/** Other keys for what a page never gets on the computer it runs on. */
export const PAGE_KEYS: Readonly<Record<string, readonly string[]>> = {
  search: ['super-space', 'alt-space'],
  overview: ['ctrl-up', 'f3'],
  'space-left': ['ctrl-left', 'ctrl-shift-left'],
  'space-right': ['ctrl-right', 'ctrl-shift-right'],
  close: ['super-w', 'alt-w'],
  quit: ['super-q', 'alt-q'],
  minimize: ['super-m', 'alt-m'],
  hide: ['super-h', 'alt-h'],
  'show-desktop': ['f11', 'alt-d'],
};
