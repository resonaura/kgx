/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import type { SystemMenuEntry, SystemMenuHost } from '@kgx/host';
import { KgxIcon } from '../../icons/lucide.js';
import type { MenuActionItem, MenuEntry } from '../menu.js';

const SystemMenuHostContext = React.createContext<SystemMenuHost | null>(null);

export interface SystemMenuHostProviderProps {
  readonly host: SystemMenuHost | null;
  readonly children?: React.ReactNode;
}

/** Provides the shell/OS context menu host so menus escape calling window bounds. */
export function SystemMenuHostProvider({
  host,
  children,
}: SystemMenuHostProviderProps): React.ReactElement {
  return (
    <SystemMenuHostContext.Provider value={host}>{children}</SystemMenuHostContext.Provider>
  );
}

export function useSystemMenuHost(): SystemMenuHost | null {
  return React.useContext(SystemMenuHostContext);
}

function readPlainText(node: React.ReactNode): string | null {
  if (typeof node === 'string') return node;
  if (typeof node === 'number') return String(node);
  if (Array.isArray(node)) {
    let out = '';
    for (const part of node) {
      if (part === null || part === undefined || typeof part === 'boolean') continue;
      const piece = readPlainText(part);
      if (piece === null) return null;
      out += piece;
    }
    return out;
  }
  return null;
}

function readIconName(icon: React.ReactNode): string | null {
  if (icon == null || typeof icon === 'boolean') return '';
  if (!React.isValidElement(icon)) return null;
  const props = icon.props as { readonly name?: unknown } | null | undefined;
  return typeof props?.name === 'string' && props.name.length > 0 ? props.name : null;
}

export interface SerializedSystemMenu {
  readonly entries: readonly SystemMenuEntry[];
  readonly handlers: ReadonlyMap<string, () => void>;
}

/**
 * Converts `MenuEntry[]` into a serializable `SystemMenuEntry[]` + callback map.
 * Returns `null` when any entry contains custom/rich React content that must render locally.
 */
export function serializeMenuEntries(items: readonly MenuEntry[]): SerializedSystemMenu | null {
  const handlers = new Map<string, () => void>();
  let nextId = 0;

  const convert = (list: readonly MenuEntry[]): SystemMenuEntry[] | null => {
    const out: SystemMenuEntry[] = [];
    for (const item of list) {
      if (item === 'separator' || item.type === 'separator') {
        out.push({ type: 'separator' });
        continue;
      }
      if (item.type === 'custom') return null;
      if (item.type === 'label') {
        const label = readPlainText(item.label);
        if (label === null) return null;
        out.push({ type: 'label', label });
        continue;
      }
      const label = readPlainText(item.label);
      if (label === null) return null;
      const iconName = readIconName(item.icon);
      if (iconName === null) return null;
      const id = `m${++nextId}`;
      if (item.onSelect) handlers.set(id, item.onSelect);
      const submenu = item.submenu ? convert(item.submenu) : undefined;
      if (item.submenu && submenu === null) return null;
      out.push({
        type: 'item',
        id,
        label,
        ...(iconName ? { iconName } : {}),
        ...(item.checked !== undefined ? { checked: item.checked } : {}),
        ...(item.shortcut !== undefined ? { shortcut: item.shortcut } : {}),
        ...(item.destructive ? { destructive: true } : {}),
        ...(item.disabled ? { disabled: true } : {}),
        ...(submenu ? { submenu } : {}),
      });
    }
    return out;
  };

  const entries = convert(items);
  return entries ? { entries, handlers } : null;
}

/** Rehydrates serialized `SystemMenuEntry[]` back into interactive `MenuEntry[]` for `MenuCardRows`. */
export function hydrateSystemMenuEntries(
  items: readonly SystemMenuEntry[],
  onSelect: (entryId: string) => void,
): readonly MenuEntry[] {
  return items.map((entry): MenuEntry => {
    if (entry.type === 'separator') return { type: 'separator' };
    if (entry.type === 'label') return { type: 'label', label: entry.label };
    const action: MenuActionItem = {
      type: 'item',
      label: entry.label,
      ...(entry.iconName
        ? { icon: <KgxIcon name={entry.iconName} size={14} strokeWidth={1.75} /> }
        : {}),
      ...(entry.checked !== undefined ? { checked: entry.checked } : {}),
      ...(entry.shortcut !== undefined ? { shortcut: entry.shortcut } : {}),
      ...(entry.destructive ? { destructive: true } : {}),
      ...(entry.disabled ? { disabled: true } : {}),
      ...(entry.submenu ? { submenu: hydrateSystemMenuEntries(entry.submenu, onSelect) } : {}),
      onSelect: () => onSelect(entry.id),
    };
    return action;
  });
}
