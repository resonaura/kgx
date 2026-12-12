/* SPDX-License-Identifier: Apache-2.0. */
import type { OpenSystemMenuBar, SystemMenuBar, SystemMenuEntry } from '../linux/menubar.js';
import { dbusShortcut, roleShortcut } from '../linux/shortcut.js';

// Linux: the application menu Electron built, served to global menu bars over DBusMenu. Electron
// registers its own menu only for X11 windows and only with libdbusmenu-glib installed; this
// one is registered for the process, which registrars such as YuzuOS match to a native Wayland
// window, and never takes an X11 window's registration from Electron.

/** What this reads of Electron's `MenuItem`; `T` is the item type itself. */
export interface MenuItemLike<T> {
  readonly type: string;
  readonly label: string;
  readonly enabled: boolean;
  readonly visible: boolean;
  readonly role?: string;
  readonly accelerator?: string | null;
  readonly submenu?: { readonly items: readonly T[] } | null;
}

/** The entries for a global menu bar, with what each item's id runs. */
export function systemMenuEntries<T extends MenuItemLike<T>>(
  items: readonly T[],
  run: (item: T) => void,
): { entries: SystemMenuEntry[]; actions: Map<string, () => void> } {
  const actions = new Map<string, () => void>();
  const convert = (list: readonly T[]): SystemMenuEntry[] =>
    list.flatMap((item): SystemMenuEntry[] => {
      if (!item.visible) return [];
      if (item.type === 'separator') return [{ type: 'separator' }];
      if (item.submenu) {
        return [
          {
            type: 'submenu',
            label: item.label,
            enabled: item.enabled,
            items: convert(item.submenu.items),
          },
        ];
      }
      const id = String(actions.size + 1);
      actions.set(id, () => run(item));
      const shortcut = item.accelerator
        ? dbusShortcut(item.accelerator)
        : item.role
          ? roleShortcut(item.role)
          : undefined;
      return [{ type: 'item', id, label: item.label, enabled: item.enabled, shortcut }];
    });
  return { entries: convert(items), actions };
}

/** Keeps a global menu bar in step with the menus it is given; opens it on first use. */
export class ElectronSystemMenu<T extends MenuItemLike<T>> {
  readonly #open: OpenSystemMenuBar;
  readonly #run: (item: T) => void;
  #bar: Promise<SystemMenuBar> | undefined;
  #actions = new Map<string, () => void>();
  #warned = false;

  constructor(open: OpenSystemMenuBar, run: (item: T) => void) {
    this.#open = open;
    this.#run = run;
  }

  /**
   * Serves `items`. Without a session bus the window keeps its own menu bar, so this warns once
   * instead of failing the menu.
   */
  async set(items: readonly T[]): Promise<void> {
    const { entries, actions } = systemMenuEntries(items, this.#run);
    this.#actions = actions;
    this.#bar ??= this.#open({ activate: (id) => this.#actions.get(id)?.() });
    try {
      (await this.#bar).set(entries);
    } catch (error) {
      this.#bar = undefined;
      if (!this.#warned) {
        this.#warned = true;
        console.warn(
          `KazumiGX: no global menu bar: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }

  close(): void {
    const bar = this.#bar;
    this.#bar = undefined;
    bar
      ?.then((open) => open.close())
      .catch((error: unknown) => {
        console.warn(
          `KazumiGX: closing the global menu bar: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
  }
}
