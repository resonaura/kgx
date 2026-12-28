/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Variant, type DBusConnection } from '@kgx/platform-desktop';
import type { BarMenu } from '@kgx/shell';
import type { MenuEntry } from '@kgx/ui';
import { keysOf } from '../../apps/menus.js';
import { fields, number, plain, text, type Properties } from '../bus.js';

export const DBUSMENU_INTERFACE = 'com.canonical.dbusmenu';

/** Raw decoded node from `com.canonical.dbusmenu.GetLayout`: `(ia{sv}av)`. */
export interface DbusMenuNode {
  readonly id: number;
  readonly props: Properties;
  readonly children: readonly DbusMenuNode[];
}

const KEY_ALIASES: Readonly<Record<string, string>> = {
  control: 'Ctrl',
  ctrl: 'Ctrl',
  shift: 'Shift',
  alt: 'Alt',
  super: 'Super',
  meta: 'Super',
  super_l: 'Super',
  super_r: 'Super',
  backspace: 'Backspace',
  return: 'Return',
  kp_enter: 'Return',
  escape: 'Escape',
  tab: 'Tab',
  delete: 'Delete',
  up: 'Up',
  down: 'Down',
  left: 'Left',
  right: 'Right',
  plus: 'Plus',
  minus: '-',
};

/** Strips GTK/Qt mnemonic underscores (`_File` -> `File`, `Save __As` -> `Save _As`). */
export function stripMnemonic(label: string): string {
  return label.replace(
    /__(.)|_([^_])/g,
    (_, escaped: string | undefined, letter: string | undefined) =>
      escaped !== undefined ? `_${escaped}` : (letter ?? ''),
  );
}

/** Formats a `com.canonical.dbusmenu` `shortcut` property (`aas`) into shell key glyphs. */
export function formatDbusShortcut(value: unknown): string | undefined {
  if (!Array.isArray(value) || value.length === 0) return undefined;
  const chord = value[0];
  if (!Array.isArray(chord) || chord.length === 0) return undefined;
  const parts = chord
    .filter((token): token is string => typeof token === 'string' && token.length > 0)
    .map((token) => KEY_ALIASES[token.toLowerCase()] ?? token);
  if (parts.length === 0) return undefined;
  const formatted = keysOf(parts.join('+'));
  return formatted.length > 0 ? formatted : undefined;
}

/** Decodes a plain-unwrapped `(ia{sv}av)` layout tuple recursively. */
export function parseDbusMenuNode(raw: unknown): DbusMenuNode | null {
  if (!Array.isArray(raw) || raw.length < 3) return null;
  const id = number(raw[0]);
  const props = fields(raw[1]);
  const rawChildren = Array.isArray(raw[2]) ? raw[2] : [];
  const children = rawChildren.flatMap((child) => {
    const parsed = parseDbusMenuNode(child);
    return parsed ? [parsed] : [];
  });
  return { id, props, children };
}

/** Collapses leading, trailing, and consecutive separators. */
export function tidyEntries(entries: readonly MenuEntry[]): readonly MenuEntry[] {
  const out: MenuEntry[] = [];
  for (const entry of entries) {
    if (entry === 'separator') {
      if (out.length === 0 || out.at(-1) === 'separator') continue;
      out.push(entry);
    } else {
      out.push(entry);
    }
  }
  while (out.at(-1) === 'separator') out.pop();
  return out;
}

function toEntries(
  nodes: readonly DbusMenuNode[],
  onClick: (id: number) => void,
): readonly MenuEntry[] {
  const out: MenuEntry[] = [];
  for (const node of nodes) {
    const { props } = node;
    if (props.visible === false) continue;
    if (text(props.type) === 'separator') {
      out.push('separator');
      continue;
    }
    const label = stripMnemonic(text(props.label));
    if (label === '') continue;
    const disabled = props.enabled === false;
    const isSubmenu = node.children.length > 0 || text(props['children-display']) === 'submenu';
    if (isSubmenu) {
      out.push({
        label,
        disabled,
        submenu: toEntries(node.children, onClick),
      });
      continue;
    }
    const shortcut = formatDbusShortcut(props.shortcut);
    const toggleType = text(props['toggle-type']);
    const toggleState = number(props['toggle-state']);
    const checked =
      toggleType === 'checkmark' || toggleType === 'radio' ? toggleState === 1 : undefined;
    out.push({
      label,
      disabled,
      ...(shortcut === undefined ? {} : { shortcut }),
      ...(checked === undefined ? {} : { checked }),
      onSelect: () => onClick(node.id),
    });
  }
  return tidyEntries(out);
}

/** Converts a decoded `com.canonical.dbusmenu` root node into shell `BarMenu[]`. */
export function dbusMenuToBarMenus(
  root: DbusMenuNode,
  onClick: (id: number) => void,
): readonly BarMenu[] {
  const menus: BarMenu[] = [];
  for (const child of root.children) {
    if (child.props.visible === false) continue;
    if (text(child.props.type) === 'separator') continue;
    const label = stripMnemonic(text(child.props.label));
    if (label === '') continue;
    menus.push({
      id: `dbusmenu-${child.id}`,
      label,
      items: toEntries(child.children, onClick),
    });
  }
  return menus;
}

export interface LiveMenuSession {
  readonly menus: () => readonly BarMenu[];
  readonly stop: () => void;
}

const SETTLE_MS = 40;

/**
 * Connects to a remote `com.canonical.dbusmenu` object, expands lazy top-level submenus via
 * `AboutToShow`, subscribes to `LayoutUpdated` / `ItemsPropertiesUpdated`, and dispatches clicks.
 */
export function openDbusMenuSession(options: {
  readonly bus: DBusConnection;
  readonly service: string;
  readonly path: string;
  readonly onChange: () => void;
  readonly report?: (message: string) => void;
}): LiveMenuSession {
  const { bus, service, path, onChange, report } = options;
  let current: readonly BarMenu[] = [];
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubs: readonly (() => Promise<void>)[] = [];

  const call = async (
    member: string,
    signature: string,
    body: readonly unknown[],
  ): Promise<readonly unknown[]> => {
    const reply = await bus.call({
      destination: service,
      path,
      interface: DBUSMENU_INTERFACE,
      member,
      signature,
      body,
    });
    return reply.map(plain);
  };

  const click = (id: number): void => {
    const timestamp = Math.floor(Date.now() / 1000) >>> 0;
    void call('Event', 'isvu', [id, 'clicked', new Variant('i', 0), timestamp]).catch(
      (error: unknown) => report?.(`dbusmenu Event(${id}): ${String(error)}`),
    );
  };

  const getLayout = async (parentId: number, depth: number): Promise<DbusMenuNode | null> => {
    const [, rawLayout] = await call('GetLayout', 'iias', [parentId, depth, []]);
    return parseDbusMenuNode(rawLayout);
  };

  const refresh = async (): Promise<void> => {
    if (stopped) return;
    try {
      await call('AboutToShow', 'i', [0]).catch(() => undefined);
      const root = await getLayout(0, -1);
      if (stopped || !root) return;
      // Qt/KDE/Electron apps often populate top-level dropdowns lazily on AboutToShow(childId).
      const expandedChildren = await Promise.all(
        root.children.map(async (child) => {
          if (
            child.children.length === 0 &&
            child.props.visible !== false &&
            text(child.props['children-display']) === 'submenu'
          ) {
            await call('AboutToShow', 'i', [child.id]).catch(() => undefined);
            const loaded = await getLayout(child.id, -1).catch(() => null);
            if (loaded) return loaded;
          }
          return child;
        }),
      );
      if (stopped) return;
      current = dbusMenuToBarMenus({ ...root, children: expandedChildren }, click);
      onChange();
    } catch (error) {
      if (!stopped) report?.(`dbusmenu ${service}${path}: ${String(error)}`);
    }
  };

  const schedule = (): void => {
    if (stopped) return;
    timer ??= setTimeout(() => {
      timer = undefined;
      void refresh();
    }, SETTLE_MS);
  };

  void (async () => {
    try {
      const subs = await Promise.all([
        bus.subscribe(
          { sender: service, path, interface: DBUSMENU_INTERFACE, member: 'LayoutUpdated' },
          schedule,
        ),
        bus.subscribe(
          {
            sender: service,
            path,
            interface: DBUSMENU_INTERFACE,
            member: 'ItemsPropertiesUpdated',
          },
          schedule,
        ),
      ]);
      if (stopped) {
        await Promise.all(subs.map((stop) => stop()));
        return;
      }
      unsubs = subs;
    } catch (error) {
      if (!stopped) report?.(`dbusmenu subscribe ${service}: ${String(error)}`);
    }
    await refresh();
  })();

  return {
    menus: () => current,
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      const pending = unsubs;
      unsubs = [];
      void Promise.all(pending.map((stop) => stop())).catch(() => undefined);
    },
  };
}
