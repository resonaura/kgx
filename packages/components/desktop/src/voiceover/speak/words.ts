/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { useTranslation } from '../../locale/i18n.js';
import type { Message } from '../../locale/messages.js';
import type { AreaKind, Item, Kind } from '../read/walk.js';
import type { Level } from '../settings.js';

export type Words = ReturnType<typeof useTranslation>;

const KINDS: Readonly<Record<Kind, Message>> = {
  button: 'button',
  checkbox: 'checkbox',
  switch: 'switch',
  radio: 'radio button',
  link: 'link',
  tab: 'tab',
  'menu-item': 'menu item',
  option: 'item',
  row: 'row',
  slider: 'slider',
  field: 'text field',
  popup: 'pop-up button',
  heading: 'heading level {level}',
  image: 'image',
  progress: 'progress indicator',
  group: 'group',
  toolbar: 'toolbar',
  list: 'list',
  table: 'table',
  text: 'text',
};
const AREAS: Readonly<Record<AreaKind, Message>> = {
  menu: 'menu',
  dialog: 'dialog',
  window: 'window',
  menubar: 'menu bar',
  dock: 'spokenDock',
  region: 'group',
  desktop: 'spokenDesktop',
};

export const kindWords = ({ kind, level, states }: Item, t: Words): string =>
  states.secret
    ? t('secure text field')
    : kind === 'heading'
      ? level === undefined
        ? t('heading')
        : t('heading level {level}', { level })
      : t(states.opens && kind === 'button' ? 'menu button' : KINDS[kind]);

export function stateWords({ kind, states }: Item, t: Words): readonly string[] {
  const said: string[] = [];
  if (states.checked !== undefined) {
    if (kind === 'switch') said.push(t(states.checked ? 'on' : 'spokenOff'));
    else if (kind === 'radio') said.push(t(states.checked ? 'selected' : 'not selected'));
    else said.push(t(states.checked ? 'checked' : 'unchecked'));
  }
  if (states.selected) said.push(t('selected'));
  if (states.pressed !== undefined) said.push(t(states.pressed ? 'on' : 'spokenOff'));
  if (states.expanded !== undefined && !states.opens) {
    said.push(t(states.expanded ? 'expanded' : 'collapsed'));
  }
  if (states.disabled) said.push(t('dimmed'));
  if (states.required) said.push(t('required'));
  if (states.invalid) said.push(t('invalid data'));
  if (states.busy) said.push(t('busy'));
  return said;
}

/** The value of a field may be long, and is only begun when the cursor comes to it. */
export function valueWords({ value, kind, name, states }: Item, t: Words): string | undefined {
  // Whatever a host tells, a password is not said aloud.
  if (states.secret || value === undefined || value === name) return undefined;
  const said = value.replace(/\s+/g, ' ').trim();
  if (said === '') return kind === 'field' ? t('empty') : undefined;
  return said.length > 280 ? `${said.slice(0, 280).replace(/\S+$/, '')}…` : said;
}

/** What the person can do here, for those who do not know yet. */
export function hintWords({ kind, holds, states, presses }: Item, t: Words): string | undefined {
  if (states.disabled) return undefined;
  if (holds !== undefined) return t('To enter it, press Control-Option-Shift-Down Arrow.');
  switch (kind) {
    case 'slider':
      return t('To change it, press Control-Option-Up Arrow or Down Arrow.');
    case 'field':
      return t('To write in it, press Control-Option-Space.');
    case 'button':
    case 'menu-item':
    case 'popup':
    case 'link':
    case 'tab':
      return t('To press it, press Control-Option-Space.');
    case 'checkbox':
    case 'switch':
    case 'radio':
      return t('To change it, press Control-Option-Space.');
    default:
      return presses ? t('To press it, press Control-Option-Space.') : undefined;
  }
}

/**
 * Everything that is said of a thing, in the order it is said. The groups are those that the cursor
 * has come into.
 */
export function itemWords(
  item: Item,
  t: Words,
  level: Level,
  entered: readonly string[] = [],
  place?: { readonly at: number; readonly of: number },
): readonly string[] {
  const { name, kind, holds } = item;
  const value = valueWords(item, t);
  const plain = kind === 'text';
  return [
    ...(level === 'low' ? [] : entered.map((group) => `${group}, ${t('group')}`)),
    name === '' && !plain && level === 'low' ? kindWords(item, t) : name,
    ...(value === undefined ? [] : [value]),
    ...stateWords(item, t),
    ...(level === 'low' || plain ? [] : [kindWords(item, t)]),
    ...(holds === undefined || level === 'low' ? [] : [t('{count} items', { count: holds })]),
    ...(level === 'high' && place && !plain
      ? [t('{number} of {count}', { number: place.at, count: place.of })]
      : []),
  ].filter((one) => one !== '');
}

export const areaWords = (kind: AreaKind, name: string, t: Words): string =>
  name === '' || kind === 'dock' || kind === 'desktop' || kind === 'menubar'
    ? t(AREAS[kind])
    : `${name}, ${t(AREAS[kind])}`;
