/* SPDX-License-Identifier: Apache-2.0. */

import type { DBusConnection } from './bus.js';
import { DBusError, type DBusInterface } from './objects.js';
import { Variant } from './wire.js';

// An application menu over Canonical's DBusMenu protocol (com.canonical.dbusmenu, version 3),
// which global menu bars read: GNOME Shell extensions such as YuzuOS, KDE Plasma, vala-panel.

export type SystemMenuEntry =
  | {
      readonly type: 'item';
      readonly id: string;
      readonly label: string;
      readonly enabled?: boolean;
      /** One key combination in DBusMenu's terms, such as `['Control', 'Shift', 'n']`. */
      readonly shortcut?: readonly string[];
    }
  | { readonly type: 'separator' }
  | {
      readonly type: 'submenu';
      readonly label: string;
      readonly enabled?: boolean;
      readonly items: readonly SystemMenuEntry[];
    };

export const DBUSMENU = 'com.canonical.dbusmenu';
const INVALID = 'org.freedesktop.DBus.Error.InvalidArgs';

interface Node {
  readonly properties: Map<string, Variant>;
  readonly children: number[];
  readonly choice?: string;
  readonly enabled: boolean;
}

type Layout = [number, Map<string, Variant>, Variant[]];

/** Doubles underscores: DBusMenu reads a single one as a mnemonic marker. */
function label(text: string): Variant {
  return new Variant('s', text.replaceAll('_', '__'));
}

/** Serves one menu tree at `path`; `set` replaces it and tells readers to fetch it again. */
export class SystemMenu {
  readonly path: string;
  readonly #bus: DBusConnection;
  readonly #activate: (id: string) => void;
  readonly #unexport: () => void;
  #nodes = new Map<number, Node>([[0, { properties: new Map(), children: [], enabled: true }]]);
  #nextId = 1;
  #revision = 1;

  constructor(bus: DBusConnection, path: string, activate: (id: string) => void) {
    this.#bus = bus;
    this.path = path;
    this.#activate = activate;
    this.#unexport = bus.export(path, this.#interface());
  }

  get revision(): number {
    return this.#revision;
  }

  set(entries: readonly SystemMenuEntry[]): void {
    const nodes = new Map<number, Node>();
    const root: Node = {
      properties: new Map([['children-display', new Variant('s', 'submenu')]]),
      children: [],
      enabled: true,
    };
    nodes.set(0, root);
    this.#add(nodes, root, entries);
    this.#nodes = nodes;
    this.#revision += 1;
    if (!this.#bus.closed) {
      this.#bus.emit({
        path: this.path,
        interface: DBUSMENU,
        member: 'LayoutUpdated',
        signature: 'ui',
        body: [this.#revision, 0],
      });
    }
  }

  dispose(): void {
    this.#unexport();
  }

  // Ids are never reused, so an event for an item of an older layout cannot reach a new one. An
  // item in a disabled submenu cannot be chosen either, though only the submenu shows disabled.
  #add(nodes: Map<number, Node>, parent: Node, entries: readonly SystemMenuEntry[]): void {
    for (const entry of entries) {
      const id = this.#nextId++;
      const properties = new Map<string, Variant>();
      let node: Node;
      if (entry.type === 'separator') {
        properties.set('type', new Variant('s', 'separator'));
        node = { properties, children: [], enabled: false };
      } else {
        properties.set('label', label(entry.label));
        if (entry.enabled === false) properties.set('enabled', new Variant('b', false));
        const enabled = entry.enabled !== false && parent.enabled;
        if (entry.type === 'item') {
          if (entry.shortcut?.length)
            properties.set('shortcut', new Variant('aas', [[...entry.shortcut]]));
          node = { properties, children: [], choice: entry.id, enabled };
        } else {
          properties.set('children-display', new Variant('s', 'submenu'));
          node = { properties, children: [], enabled };
          this.#add(nodes, node, entry.items);
        }
      }
      nodes.set(id, node);
      parent.children.push(id);
    }
  }

  #node(id: unknown): Node {
    const node = typeof id === 'number' ? this.#nodes.get(id) : undefined;
    if (!node) throw new DBusError(INVALID, `No menu item ${String(id)}.`);
    return node;
  }

  #layout(id: number, depth: number, names: readonly string[]): Layout {
    const node = this.#node(id);
    const children =
      depth === 0
        ? []
        : node.children.map(
            (child) => new Variant('(ia{sv}av)', this.#layout(child, depth - 1, names)),
          );
    return [id, this.#properties(node, names), children];
  }

  #properties(node: Node, names: readonly string[]): Map<string, Variant> {
    if (!names.length) return node.properties;
    return new Map([...node.properties].filter(([name]) => names.includes(name)));
  }

  #event(id: unknown, name: unknown): boolean {
    const node = typeof id === 'number' ? this.#nodes.get(id) : undefined;
    if (!node) return false;
    if (name === 'clicked' && node.choice !== undefined && node.enabled)
      this.#activate(node.choice);
    return true;
  }

  #interface(): DBusInterface {
    const strings = (value: unknown): string[] =>
      Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string') : [];
    const ids = (value: unknown): number[] =>
      Array.isArray(value) ? value.filter((id): id is number => typeof id === 'number') : [];
    return {
      name: DBUSMENU,
      methods: {
        GetLayout: {
          in: 'iias',
          out: 'u(ia{sv}av)',
          call: ([parent, depth, names]) => [
            this.#revision,
            this.#layout(
              Number(parent),
              typeof depth === 'number' && depth >= 0 ? depth : -1,
              strings(names),
            ),
          ],
        },
        GetGroupProperties: {
          in: 'aias',
          out: 'a(ia{sv})',
          call: ([wanted, names]) => {
            const list = ids(wanted);
            const chosen = list.length
              ? list.filter((id) => this.#nodes.has(id))
              : [...this.#nodes.keys()];
            return [chosen.map((id) => [id, this.#properties(this.#node(id), strings(names))])];
          },
        },
        GetProperty: {
          in: 'is',
          out: 'v',
          call: ([id, name]) => {
            const value = this.#node(id).properties.get(String(name));
            if (!value)
              throw new DBusError(INVALID, `Menu item ${String(id)} has no ${String(name)}.`);
            return [value];
          },
        },
        Event: {
          in: 'isvu',
          out: '',
          call: ([id, name]) => {
            if (!this.#event(id, name)) throw new DBusError(INVALID, `No menu item ${String(id)}.`);
            return [];
          },
        },
        EventGroup: {
          in: 'a(isvu)',
          out: 'ai',
          call: ([events]) => {
            const list = Array.isArray(events) ? events : [];
            const failed = list
              .filter((event): event is unknown[] => Array.isArray(event))
              .filter(([id, name]) => !this.#event(id, name))
              .map(([id]) => Number(id));
            if (list.length && failed.length === list.length)
              throw new DBusError(INVALID, 'No such menu items.');
            return [failed];
          },
        },
        AboutToShow: {
          in: 'i',
          out: 'b',
          call: ([id]) => {
            this.#node(id);
            return [false];
          },
        },
        AboutToShowGroup: {
          in: 'ai',
          out: 'aiai',
          call: ([wanted]) => [[], ids(wanted).filter((id) => !this.#nodes.has(id))],
        },
      },
      properties: {
        Version: { signature: 'u', get: () => 3 },
        TextDirection: { signature: 's', get: () => 'ltr' },
        Status: { signature: 's', get: () => 'normal' },
        IconThemePath: { signature: 'as', get: () => [] },
      },
      signals: {
        ItemsPropertiesUpdated: 'a(ia{sv})a(ias)',
        LayoutUpdated: 'ui',
        ItemActivationRequested: 'iu',
      },
    };
  }
}
