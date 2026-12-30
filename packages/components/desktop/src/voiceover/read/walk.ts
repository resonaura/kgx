/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AccessBox, AccessNode, AccessStates } from '@kgx/host';
import type { Grouping, RotorKind } from '../settings.js';

/** What a thing is to somebody who hears it. */
export type Kind =
  | 'button'
  | 'checkbox'
  | 'switch'
  | 'radio'
  | 'link'
  | 'tab'
  | 'menu-item'
  | 'option'
  | 'row'
  | 'slider'
  | 'field'
  | 'popup'
  | 'heading'
  | 'image'
  | 'progress'
  | 'group'
  | 'toolbar'
  | 'list'
  | 'table'
  | 'text';

export interface Item {
  readonly id: string;
  readonly kind: Kind;
  readonly name: string;
  readonly value?: string;
  readonly states: AccessStates;
  readonly level?: number;
  readonly box?: AccessBox;
  readonly presses: boolean;
  readonly focuses: boolean;
  /** The groups with a name that it is in, from the outside in. */
  readonly groups: readonly string[];
  /** It is a group that has to be entered. */
  readonly holds?: number;
}
export type AreaKind = 'menu' | 'dialog' | 'window' | 'menubar' | 'dock' | 'region' | 'desktop';
export interface Area {
  readonly id: string;
  readonly kind: AreaKind;
  readonly name: string;
  readonly node: AccessNode;
  /** Areas of their own that are in it too. */
  readonly without?: ReadonlySet<string>;
}

const KINDS: Readonly<Record<string, Kind>> = {
  button: 'button',
  colorwell: 'button',
  checkbox: 'checkbox',
  menuitemcheckbox: 'checkbox',
  switch: 'switch',
  radio: 'radio',
  menuitemradio: 'radio',
  link: 'link',
  tab: 'tab',
  menuitem: 'menu-item',
  option: 'option',
  treeitem: 'row',
  gridcell: 'option',
  slider: 'slider',
  textbox: 'field',
  searchbox: 'field',
  spinbutton: 'field',
  combobox: 'popup',
  heading: 'heading',
  img: 'image',
  progressbar: 'progress',
  meter: 'progress',
};
const HOLDERS: Readonly<Record<string, Kind>> = {
  group: 'group',
  radiogroup: 'group',
  tabpanel: 'group',
  region: 'group',
  form: 'group',
  navigation: 'group',
  complementary: 'group',
  main: 'group',
  article: 'group',
  toolbar: 'toolbar',
  tablist: 'toolbar',
  list: 'list',
  listbox: 'list',
  tree: 'list',
  menu: 'list',
  table: 'table',
  grid: 'table',
};
/** Where one of these is in another, both can be gone to: a row and the button at its end. */
const PRESSED: ReadonlySet<Kind> = new Set<Kind>([
  'button',
  'checkbox',
  'switch',
  'radio',
  'link',
  'slider',
  'field',
  'popup',
]);
const LAYERS: Readonly<Record<string, AreaKind>> = {
  menu: 'menu',
  dialog: 'dialog',
  alertdialog: 'dialog',
};
const NOBODY: ReadonlySet<string> = new Set();
const NOTHING_SAID = /^[\s\p{P}\p{S}\p{Co}]*$/u;

/** The marks that the shell gives the boxes of its windows. */
export const windowMark = (id: number): string => `kgx-window-${id}`;
const isWindow = ({ mark }: AccessNode): boolean => mark?.startsWith('kgx-window-') === true;

/** All words inside, as they follow each other. */
export function wordsOf(node: AccessNode): string {
  const said: string[] = [];
  const walk = (one: AccessNode, own: boolean): void => {
    if (!own && one.label !== undefined) said.push(one.label);
    else if (one.text !== undefined) said.push(one.text);
    else for (const child of one.children) walk(child, false);
  };
  walk(node, true);
  return said.join(' ').replace(/\s+/g, ' ').trim();
}

const has = (node: AccessNode, test: (one: AccessNode) => boolean): boolean =>
  test(node) || node.children.some((child) => has(child, test));

function itemOf(node: AccessNode, kind: Kind, groups: readonly string[]): Item {
  const { id, label, value, states, level, box, presses = false, focuses = false } = node;
  return {
    id,
    kind,
    name: label ?? wordsOf(node),
    ...(value === undefined ? {} : { value }),
    states,
    ...(level === undefined ? {} : { level }),
    ...(box ? { box } : {}),
    presses,
    focuses,
    groups,
  };
}

/** What can be gone to in an area, in the order it is read. */
export function itemsOf(
  root: AccessNode,
  grouping: Grouping,
  without: ReadonlySet<string> = NOBODY,
): readonly Item[] {
  const items: Item[] = [];
  const walk = (node: AccessNode, groups: readonly string[], inside: boolean): void => {
    const { role = '', label, text, children, box } = node;
    if ((isWindow(node) && node !== root) || without.has(node.id)) return;
    if (LAYERS[role] !== undefined && node !== root) return;
    if (role === 'scrollbar' || role === 'separator') return;
    const kind = KINDS[role];
    if (kind !== undefined) {
      // A row that is itself a button is said once; what else is in it can be gone to as well.
      if (box && !(inside && !PRESSED.has(kind))) items.push(itemOf(node, kind, groups));
      for (const child of children) deeper(child, groups);
      return;
    }
    const holder = HOLDERS[role] ?? (label !== undefined && children.length > 0 ? 'group' : null);
    if (holder && node !== root) {
      if (!has(node, (one) => one !== node && one.box !== undefined)) return;
      if (grouping === 'enter' && label !== undefined) {
        const holds = itemsOf(node, 'ignore').length;
        if (holds > 1) {
          items.push({ ...itemOf(node, holder, groups), holds });
          return;
        }
      }
      const named = label === undefined || grouping === 'ignore' ? groups : [...groups, label];
      for (const child of children) walk(child, named, inside);
      return;
    }
    if (label !== undefined && node !== root && children.length === 0) {
      if (box) items.push(itemOf(node, text === undefined ? 'image' : 'text', groups));
      return;
    }
    if (text !== undefined && box && !NOTHING_SAID.test(text)) {
      items.push(itemOf(node, 'text', groups));
    }
    for (const child of children) walk(child, groups, inside);
  };
  /** Inside of something that is pressed only what can be used by itself is of interest. */
  const deeper = (node: AccessNode, groups: readonly string[]): void => {
    const kind = KINDS[node.role ?? ''];
    if (kind !== undefined && PRESSED.has(kind)) walk(node, groups, true);
    else for (const child of node.children) deeper(child, groups);
  };
  walk(root, [], false);
  return items;
}

/** The areas of the screen, with what is in front first. */
export function areasOf(root: AccessNode, focused: number | null): readonly Area[] {
  const mine = focused === null ? undefined : windowMark(focused);
  const layers: Area[] = [];
  const rest: Area[] = [];
  let window: Area | undefined;
  const area = (node: AccessNode, kind: AreaKind, name = node.label ?? ''): Area => ({
    id: node.id,
    kind,
    name,
    node,
  });
  const drawn = (node: AccessNode): boolean => has(node, ({ box }) => box !== undefined);
  const walk = (node: AccessNode): void => {
    const { role = '', mark } = node;
    if (isWindow(node)) {
      // Menus of the other windows are behind this one.
      if (mark !== mine) return;
      if (drawn(node)) window = area(node, 'window', titleOf(node));
    } else {
      const layer = LAYERS[role];
      if (layer !== undefined && node !== root) {
        if (!drawn(node)) return;
        layers.push(area(node, layer));
      } else if (!window || !within) {
        if (role === 'menubar') rest.push(area(node, 'menubar'));
        else if (role === 'toolbar') rest.push(area(node, 'dock'));
        else if (role === 'region' && drawn(node)) rest.push(area(node, 'region'));
      }
    }
    const was = within;
    within ||= isWindow(node) || LAYERS[role] !== undefined;
    for (const child of node.children) walk(child);
    within = was;
  };
  let within = false;
  walk(root);
  const order: readonly AreaKind[] = ['menubar', 'dock', 'region'];
  return [
    ...layers.reverse(),
    ...(window ? [window] : []),
    ...rest.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)),
    { ...area(root, 'desktop'), without: new Set(rest.map(({ id }) => id)) },
  ];
}

/** The title that the frame of a window has. */
function titleOf(node: AccessNode): string {
  if (node.label !== undefined) return node.label;
  for (const child of node.children) {
    const title = titleOf(child);
    if (title !== '') return title;
  }
  return '';
}

export const nodeWith = (root: AccessNode, id: string): AccessNode | undefined => {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = nodeWith(child, id);
    if (found) return found;
  }
  return undefined;
};

/** The smallest thing at a place. */
export function itemAt(items: readonly Item[], x: number, y: number): Item | undefined {
  let found: Item | undefined;
  let least = Infinity;
  for (const item of items) {
    const { box } = item;
    if (!box || x < box.x || y < box.y || x > box.x + box.width || y > box.y + box.height) continue;
    const size = box.width * box.height;
    if (size > least) continue;
    least = size;
    found = item;
  }
  return found;
}

const CONTROLS: ReadonlySet<Kind> = new Set<Kind>([
  'button',
  'checkbox',
  'switch',
  'radio',
  'slider',
  'field',
  'popup',
  'tab',
]);

/** The things of an area that a list of the rotor has. */
export function rotorItems(area: Area, kind: RotorKind): readonly Item[] {
  if (kind === 'lists' || kind === 'landmarks') {
    const wanted = kind === 'lists' ? ['list', 'table'] : ['group', 'toolbar'];
    const found: Item[] = [];
    const walk = (node: AccessNode): void => {
      const holder = HOLDERS[node.role ?? ''];
      const inside =
        node !== area.node && (isWindow(node) || LAYERS[node.role ?? ''] !== undefined);
      if (inside) return;
      if (holder !== undefined && node.label !== undefined && node !== area.node && node.box) {
        const [first] = itemsOf(node, 'ignore');
        // The cursor goes to the first thing in it, for a group is nothing to press.
        if (wanted.includes(holder) && first) {
          found.push({ ...first, name: node.label, kind: holder, groups: [] });
        }
      }
      for (const child of node.children) walk(child);
    };
    walk(area.node);
    return found;
  }
  return itemsOf(area.node, 'ignore', area.without).filter((item) =>
    kind === 'headings'
      ? item.kind === 'heading'
      : kind === 'links'
        ? item.kind === 'link'
        : kind === 'fields'
          ? item.kind === 'field'
          : kind === 'images'
            ? item.kind === 'image'
            : CONTROLS.has(item.kind),
  );
}
