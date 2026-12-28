/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DBusConnection } from '@kgx/platform-desktop';
import { number, text } from '../bus.js';

export const REGISTRAR_NAME = 'com.canonical.AppMenu.Registrar';
export const REGISTRAR_PATH = '/com/canonical/AppMenu/Registrar';
const DBUS_NAME = 'org.freedesktop.DBus';

export interface RegisteredMenu {
  readonly service: string;
  readonly path: string;
}

export interface AppMenuRegistrar {
  readonly forWindow: (x11WindowId: number) => RegisteredMenu | undefined;
  readonly all: () => ReadonlyMap<number, RegisteredMenu>;
  readonly subscribe: (listener: () => void) => () => void;
  readonly stop: () => void;
}

/**
 * Exports `com.canonical.AppMenu.Registrar` on the session bus so Qt, KDE, Chromium/Electron,
 * and GTK-appmenu X11 windows can publish their `com.canonical.dbusmenu` object paths.
 */
export async function openAppMenuRegistrar(
  bus: DBusConnection,
  report?: (message: string) => void,
): Promise<AppMenuRegistrar> {
  const entries = new Map<number, RegisteredMenu>();
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  const unregister = (windowId: number): boolean => {
    if (!entries.delete(windowId)) return false;
    bus.emit({
      path: REGISTRAR_PATH,
      interface: REGISTRAR_NAME,
      member: 'WindowUnregistered',
      signature: 'u',
      body: [windowId],
    });
    notify();
    return true;
  };

  const unexport = bus.export(REGISTRAR_PATH, {
    name: REGISTRAR_NAME,
    signals: {
      WindowRegistered: 'uso',
      WindowUnregistered: 'u',
    },
    methods: {
      RegisterWindow: {
        in: 'uo',
        out: '',
        call: ([rawWindowId, rawPath], sender) => {
          const windowId = number(rawWindowId);
          const path = text(rawPath);
          const service = sender ?? '';
          if (service === '' || path === '') return [];
          entries.set(windowId, { service, path });
          bus.emit({
            path: REGISTRAR_PATH,
            interface: REGISTRAR_NAME,
            member: 'WindowRegistered',
            signature: 'uso',
            body: [windowId, service, path],
          });
          notify();
          return [];
        },
      },
      UnregisterWindow: {
        in: 'u',
        out: '',
        call: ([rawWindowId]) => {
          unregister(number(rawWindowId));
          return [];
        },
      },
      GetMenuForWindow: {
        in: 'u',
        out: 'so',
        call: ([rawWindowId]) => {
          const entry = entries.get(number(rawWindowId));
          return entry ? [entry.service, entry.path] : ['', '/'];
        },
      },
      GetMenus: {
        in: '',
        out: 'a(uso)',
        call: () => [
          [...entries].map(([windowId, { service, path }]) => [windowId, service, path]),
        ],
      },
    },
  });

  const claimed = await bus.requestName(REGISTRAR_NAME);
  if (!claimed) {
    unexport();
    throw new Error('Another service owns com.canonical.AppMenu.Registrar.');
  }

  let stopOwnerWatch: (() => Promise<void>) | undefined;
  try {
    stopOwnerWatch = await bus.subscribe(
      { interface: DBUS_NAME, member: 'NameOwnerChanged' },
      ([, oldOwner, newOwner]) => {
        const gone = text(oldOwner);
        if (gone === '' || text(newOwner) !== '') return;
        const stale = [...entries]
          .filter(([, entry]) => entry.service === gone)
          .map(([windowId]) => windowId);
        for (const windowId of stale) unregister(windowId);
      },
    );
  } catch (error) {
    report?.(`AppMenu registrar owner watch: ${String(error)}`);
  }

  return {
    forWindow: (x11WindowId) => entries.get(x11WindowId),
    all: () => entries,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    stop: () => {
      listeners.clear();
      entries.clear();
      unexport();
      void stopOwnerWatch?.().catch(() => undefined);
    },
  };
}
