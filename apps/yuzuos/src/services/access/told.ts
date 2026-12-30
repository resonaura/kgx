/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AccessNode, AccessStates } from '@kgx/host';

/** What AT-SPI calls things, in the words of ARIA. What is left out only holds others. */
const ROLES: Readonly<Record<string, string>> = {
  button: 'button',
  'push button': 'button',
  'push button menu': 'button',
  'toggle button': 'button',
  'check box': 'checkbox',
  'check menu item': 'menuitemcheckbox',
  switch: 'switch',
  'radio button': 'radio',
  'radio menu item': 'menuitemradio',
  link: 'link',
  'page tab': 'tab',
  'page tab list': 'tablist',
  menu: 'menuitem',
  'menu item': 'menuitem',
  'tearoff menu item': 'menuitem',
  'popup menu': 'menu',
  'menu bar': 'toolbar',
  slider: 'slider',
  dial: 'slider',
  'spin button': 'spinbutton',
  entry: 'textbox',
  text: 'textbox',
  'password text': 'textbox',
  terminal: 'textbox',
  'combo box': 'combobox',
  heading: 'heading',
  image: 'img',
  icon: 'img',
  'progress bar': 'progressbar',
  'level bar': 'meter',
  list: 'list',
  'list box': 'listbox',
  'list item': 'option',
  tree: 'tree',
  'tree item': 'treeitem',
  table: 'table',
  'tree table': 'table',
  'table cell': 'gridcell',
  'tool bar': 'toolbar',
  dialog: 'dialog',
  alert: 'alertdialog',
  'file chooser': 'dialog',
  'color chooser': 'dialog',
  notification: 'alert',
  'scroll bar': 'scrollbar',
  separator: 'separator',
  grouping: 'group',
  form: 'form',
  landmark: 'region',
};
/** They have words, and nothing to use. */
const WORDS: ReadonlySet<string> = new Set([
  'label',
  'static',
  'paragraph',
  'caption',
  'description term',
  'description value',
  'section',
  'text leaf',
]);
const WRITTEN: ReadonlySet<string> = new Set(['entry', 'text', 'password text', 'terminal']);

/** The numbers of the states that are of use, as the protocol has them. */
export const STATE = {
  active: 1,
  busy: 3,
  checked: 4,
  editable: 7,
  enabled: 8,
  expandable: 9,
  expanded: 10,
  focusable: 11,
  focused: 12,
  modal: 16,
  pressed: 20,
  selectable: 22,
  selected: 23,
  sensitive: 24,
  showing: 25,
  required: 33,
  wrong: 36,
  checkable: 41,
  popup: 42,
  readOnly: 43,
} as const;

/** The states come as two numbers of 32 bits. */
export const stateIn = (bits: readonly number[], state: number): boolean =>
  (((bits[state >> 5] ?? 0) >>> (state & 31)) & 1) === 1;

/** What a program told of one thing. */
export interface Told {
  readonly id: string;
  readonly role: string;
  readonly name: string;
  readonly states: readonly number[];
  readonly text?: string;
  readonly value?: number;
  readonly acts: boolean;
  readonly box?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly children: readonly AccessNode[];
}

function statesOf(role: string, bits: readonly number[]): AccessStates {
  const is = (state: number): boolean => stateIn(bits, state);
  const checks = /^(?:check|radio|switch)/.test(role) || is(STATE.checkable);
  return {
    ...(role === 'toggle button'
      ? { pressed: is(STATE.pressed) || is(STATE.checked) }
      : checks
        ? { checked: is(STATE.checked) }
        : {}),
    ...(is(STATE.selected) ? { selected: true } : {}),
    ...(is(STATE.expandable) ? { expanded: is(STATE.expanded) } : {}),
    ...(is(STATE.sensitive) || is(STATE.enabled) ? {} : { disabled: true }),
    ...(is(STATE.required) ? { required: true } : {}),
    ...(is(STATE.wrong) ? { invalid: true } : {}),
    ...(is(STATE.busy) ? { busy: true } : {}),
    ...(is(STATE.modal) ? { modal: true } : {}),
    ...(is(STATE.readOnly) ? { readOnly: true } : {}),
    ...(role === 'password text' ? { secret: true } : {}),
    ...(is(STATE.popup) ? { opens: true } : {}),
  };
}

export function nodeOf(told: Told): AccessNode {
  const { id, role: kind, states, text = '', value, acts, box, children } = told;
  const written = WRITTEN.has(kind) || stateIn(states, STATE.editable);
  const listed = kind === 'list item' && !stateIn(states, STATE.selectable);
  const role = listed ? 'listitem' : (ROLES[kind] ?? (written ? 'textbox' : undefined));
  const name = told.name.trim();
  const words = role === undefined && WORDS.has(kind) && children.length === 0;
  const secret = kind === 'password text';
  const shown = written && !secret ? text : value?.toString();
  const said = name || text.trim();
  return {
    id,
    ...(role === undefined ? {} : { role }),
    // A frame, a panel and the like have names for programmers more often than for people.
    ...(words
      ? said === ''
        ? {}
        : { text: said }
      : role !== undefined && name !== ''
        ? { label: name }
        : {}),
    ...(shown === undefined ? {} : { value: shown }),
    states: statesOf(kind, states),
    ...(acts ? { presses: true } : {}),
    ...(stateIn(states, STATE.focusable) ? { focuses: true } : {}),
    ...(box && box.width > 0 && box.height > 0 ? { box } : {}),
    children,
  };
}
