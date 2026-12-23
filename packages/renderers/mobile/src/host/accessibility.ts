/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createContext, useContext } from 'react';
import { Children, isValidElement, type ReactNode } from 'react';
import type { AccessibilityProps, Role, ViewProps } from 'react-native';
import type { HostBoxProps, HostBoxSemantic, HostPressableProps } from '@kgx/host';

/** Roles React Native knows. Others would be dropped or refused by the native side. */
const ROLES = new Set<string>([
  'alert',
  'alertdialog',
  'application',
  'article',
  'banner',
  'button',
  'cell',
  'checkbox',
  'columnheader',
  'combobox',
  'complementary',
  'contentinfo',
  'definition',
  'dialog',
  'directory',
  'document',
  'feed',
  'figure',
  'form',
  'grid',
  'group',
  'heading',
  'img',
  'link',
  'list',
  'listitem',
  'log',
  'main',
  'marquee',
  'math',
  'menu',
  'menubar',
  'menuitem',
  'meter',
  'navigation',
  'none',
  'note',
  'option',
  'presentation',
  'progressbar',
  'radio',
  'radiogroup',
  'region',
  'row',
  'rowgroup',
  'rowheader',
  'scrollbar',
  'search',
  'searchbox',
  'separator',
  'slider',
  'spinbutton',
  'status',
  'summary',
  'switch',
  'tab',
  'table',
  'tablist',
  'tabpanel',
  'term',
  'timer',
  'toolbar',
  'tooltip',
  'tree',
  'treegrid',
  'treeitem',
]);

const NEAREST: Readonly<Record<string, Role>> = {
  listbox: 'list',
  menuitemcheckbox: 'checkbox',
  menuitemradio: 'radio',
  gridcell: 'cell',
  image: 'img',
  textbox: 'none',
};

export function nativeRole(role: string | undefined): Role | undefined {
  if (!role) return undefined;
  if (ROLES.has(role)) return role as Role;
  return NEAREST[role];
}

const SEMANTIC_ROLES: Partial<Readonly<Record<HostBoxSemantic, Role>>> = {
  header: 'banner',
  footer: 'contentinfo',
  main: 'main',
  aside: 'complementary',
  nav: 'navigation',
  article: 'article',
  list: 'list',
  'ordered-list': 'list',
  listitem: 'listitem',
  fieldset: 'group',
  table: 'table',
  thead: 'rowgroup',
  tbody: 'rowgroup',
  tr: 'row',
  th: 'columnheader',
  td: 'cell',
};

function value(
  props: Pick<HostBoxProps, 'ariaValueMin' | 'ariaValueMax' | 'ariaValueNow'>,
): AccessibilityProps {
  return props.ariaValueNow === undefined
    ? {}
    : {
        'aria-valuemin': props.ariaValueMin,
        'aria-valuemax': props.ariaValueMax,
        'aria-valuenow': props.ariaValueNow,
      };
}

/** Takes a subtree out of the accessibility tree on both platforms. */
export function hiddenFromAccessibility(hidden: boolean | undefined): AccessibilityProps {
  return hidden
    ? {
        'aria-hidden': true,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants',
      }
    : {};
}

/** Roles of one thing, whatever it is drawn with. */
const SINGLE: ReadonlySet<Role> = new Set<Role>([
  'img',
  'meter',
  'progressbar',
  'separator',
  'slider',
  'spinbutton',
  'scrollbar',
  'button',
  'link',
  'checkbox',
  'radio',
  'switch',
  'tab',
  'menuitem',
  'option',
  'treeitem',
]);

const hasElements = (children: ReactNode): boolean =>
  Children.toArray(children).some((child) => isValidElement(child));

/** The accessibility of a plain view. It is one element only when it says something itself. */
export function boxAccessibility(props: HostBoxProps): ViewProps {
  const role = nativeRole(props.role) ?? (props.semantic && SEMANTIC_ROLES[props.semantic]);
  // One element says everything inside it as one thing, and hides the controls that are there. So
  // only what is a thing in itself becomes one. A list or a group with a name stays a container.
  const speaks =
    props.ariaValueNow !== undefined ||
    (props.ariaLabel !== undefined && (role ? SINGLE.has(role) : !hasElements(props.children)));
  return {
    ...(role ? { role } : {}),
    ...(speaks ? { accessible: true } : {}),
    ...(props.ariaLabel === undefined ? {} : { 'aria-label': props.ariaLabel }),
    ...(props.ariaLabelledBy ? { 'aria-labelledby': props.ariaLabelledBy } : {}),
    ...(props.ariaModal ? { 'aria-modal': true, accessibilityViewIsModal: true } : {}),
    ...(props.ariaLive ? { 'aria-live': props.ariaLive } : {}),
    ...(props.ariaBusy === undefined ? {} : { 'aria-busy': props.ariaBusy }),
    ...(props.ariaSelected === undefined ? {} : { 'aria-selected': props.ariaSelected }),
    ...(props.ariaExpanded === undefined ? {} : { 'aria-expanded': props.ariaExpanded }),
    ...(props.disabled === undefined ? {} : { 'aria-disabled': props.disabled }),
    ...value(props),
    ...hiddenFromAccessibility(props.ariaHidden || props.inert),
  };
}

/** The accessibility of something that can be pressed. */
export function pressableAccessibility(props: HostPressableProps): ViewProps {
  const known = nativeRole(props.role);
  // Something to press with no role of its own here, such as a place in a code, is a button.
  const role = known && known !== 'none' ? known : 'button';
  // React Native has no pressed state. A toggle reads as selected, as platform toggles do.
  const selected = props.ariaSelected ?? props.ariaPressed ?? isCurrent(props.ariaCurrent);
  return {
    accessible: true,
    role,
    ...((props.ariaLabel ?? props.title) ? { 'aria-label': props.ariaLabel ?? props.title } : {}),
    ...(props.ariaLabelledBy ? { 'aria-labelledby': props.ariaLabelledBy } : {}),
    'aria-disabled': props.disabled ?? false,
    ...(props.ariaBusy === undefined ? {} : { 'aria-busy': props.ariaBusy }),
    ...(props.ariaChecked === undefined ? {} : { 'aria-checked': props.ariaChecked }),
    ...(props.ariaExpanded === undefined ? {} : { 'aria-expanded': props.ariaExpanded }),
    ...(selected === undefined ? {} : { 'aria-selected': selected }),
  };
}

function isCurrent(current: HostPressableProps['ariaCurrent']): boolean | undefined {
  return current === undefined ? undefined : current !== false;
}

/** Whether a keyboard or a remote stops at it. A phone knows one name for this, a browser the other. */
export const reachable = (is: boolean) => ({ focusable: is, tabIndex: is ? 0 : -1 }) as const;

/** What is inert only looks like what it is. Nothing inside takes the focus either. */
export const InertContext = createContext(false);

/** `reachable`, and never inside of what is inert. */
export function useReachable(is: boolean): ReturnType<typeof reachable> {
  return reachable(!useContext(InertContext) && is);
}
