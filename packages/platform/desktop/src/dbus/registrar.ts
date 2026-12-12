/* SPDX-License-Identifier: Apache-2.0. */

import { DBusConnection } from './bus.js';
import { SystemMenu, type SystemMenuEntry } from './menu.js';

// Global menu bars find a window's menu through com.canonical.AppMenu.Registrar: the window
// registers its DBusMenu object, and registers again whenever a new registrar takes the name.

export const APPMENU_REGISTRAR = 'com.canonical.AppMenu.Registrar';
const REGISTRAR_PATH = '/com/canonical/AppMenu/Registrar';

/**
 * The window id for a process without an X11 window, as on native Wayland. X11 ids have 29 bits,
 * so this one, above them all, never names another window; it is one per process because
 * registrars such as YuzuOS match it to the window by the registering connection's process.
 */
export function processMenuWindowId(pid: number = process.pid): number {
  return (0xe000_0000 | (pid & 0x1fff_ffff)) >>> 0;
}

/** Keeps a menu registered for `window` with whichever registrar owns the name. */
export class MenuRegistration {
  readonly #bus: DBusConnection;
  readonly #window: number;
  readonly #path: string;
  readonly #listeners = new Set<(registered: boolean) => void>();
  #registered = false;
  #failure: Error | undefined;
  #attempt = 0;
  #unsubscribe: (() => Promise<void>) | undefined;
  #disposed = false;

  constructor(bus: DBusConnection, window: number, path: string) {
    this.#bus = bus;
    this.#window = window;
    this.#path = path;
  }

  /** Whether a registrar accepted the menu. */
  get registered(): boolean {
    return this.#registered;
  }

  /** Why the last registration failed, until one succeeds. */
  get failure(): Error | undefined {
    return this.#failure;
  }

  async start(): Promise<void> {
    this.#bus.onClose(() => {
      this.#attempt += 1;
      this.#set(false);
    });
    this.#unsubscribe = await this.#bus.subscribe(
      {
        sender: 'org.freedesktop.DBus',
        interface: 'org.freedesktop.DBus',
        member: 'NameOwnerChanged',
        arg0: APPMENU_REGISTRAR,
      },
      (body) => void this.#follow(typeof body[2] === 'string' && body[2] !== ''),
    );
    await this.#follow(await this.#bus.hasOwner(APPMENU_REGISTRAR));
  }

  onChange(listener: (registered: boolean) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  async dispose(): Promise<void> {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#attempt += 1;
    const unsubscribe = this.#unsubscribe;
    this.#unsubscribe = undefined;
    if (this.#registered && !this.#bus.closed) {
      await this.#bus.call({
        destination: APPMENU_REGISTRAR,
        path: REGISTRAR_PATH,
        interface: APPMENU_REGISTRAR,
        member: 'UnregisterWindow',
        signature: 'u',
        body: [this.#window],
      });
    }
    this.#set(false);
    if (unsubscribe && !this.#bus.closed) await unsubscribe();
  }

  // A registrar that leaves takes its registrations along; one that arrives needs them again.
  async #follow(present: boolean): Promise<void> {
    const attempt = ++this.#attempt;
    if (!present || this.#disposed) {
      this.#set(false);
      return;
    }
    let registered = false;
    try {
      await this.#bus.call({
        destination: APPMENU_REGISTRAR,
        path: REGISTRAR_PATH,
        interface: APPMENU_REGISTRAR,
        member: 'RegisterWindow',
        signature: 'uo',
        body: [this.#window, this.#path],
      });
      registered = true;
    } catch (error) {
      // Refused (another connection holds the window id) or gone meanwhile: the menu stays
      // unshown, and `failure` says why.
      if (attempt === this.#attempt)
        this.#failure = error instanceof Error ? error : new Error(String(error));
    }
    if (attempt !== this.#attempt) return;
    if (registered) this.#failure = undefined;
    this.#set(registered);
  }

  #set(registered: boolean): void {
    if (registered === this.#registered) return;
    this.#registered = registered;
    for (const listener of this.#listeners) listener(registered);
  }
}

export interface SystemMenuBarOptions {
  /** The window's X11 id; defaults to `processMenuWindowId()`, for a process without one. */
  readonly window?: number;
  /** Called with an item's id when the menu bar chooses it. */
  readonly activate: (id: string) => void;
  /** Defaults to a new session-bus connection, closed with the menu bar. */
  readonly bus?: DBusConnection;
  readonly path?: string;
}

export interface SystemMenuBar {
  /** Whether a global menu bar holds the menu; while it does, the window need not draw one. */
  readonly shown: boolean;
  /** Why a registrar refused the menu, while it is not shown. */
  readonly failure: Error | undefined;
  set(entries: readonly SystemMenuEntry[]): void;
  onChange(listener: (shown: boolean) => void): () => void;
  close(): Promise<void>;
}

/** Exports an application menu over DBusMenu and registers it for the window. */
export async function openSystemMenuBar(options: SystemMenuBarOptions): Promise<SystemMenuBar> {
  const own = options.bus === undefined;
  const bus = options.bus ?? (await DBusConnection.session());
  const window = options.window ?? processMenuWindowId();
  const path = options.path ?? `/com/canonical/menu/${window.toString(16).toUpperCase()}`;
  const menu = new SystemMenu(bus, path, options.activate);
  const registration = new MenuRegistration(bus, window, path);
  try {
    await registration.start();
  } catch (error) {
    menu.dispose();
    if (own) bus.close();
    throw error;
  }
  return {
    get shown() {
      return registration.registered;
    },
    get failure() {
      return registration.failure;
    },
    set: (entries) => menu.set(entries),
    onChange: (listener) => registration.onChange(listener),
    close: async () => {
      try {
        await registration.dispose();
      } finally {
        menu.dispose();
        if (own) bus.close();
      }
    },
  };
}
