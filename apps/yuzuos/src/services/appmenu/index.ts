/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DBusConnection } from '@kgx/platform-desktop';
import type { BarMenu } from '@kgx/shell';
import type { ClientAppMenu, ClientWindowState, Compositor } from '@kgx/spaces';
import { openDbusMenuSession, type LiveMenuSession } from './dbusmenu.js';
import { openGtkMenuSession } from './gtkmenu.js';
import { openAppMenuRegistrar, type AppMenuRegistrar } from './registrar.js';

export type { AppMenuRegistrar, RegisteredMenu } from './registrar.js';
export { openAppMenuRegistrar, REGISTRAR_NAME, REGISTRAR_PATH } from './registrar.js';
export {
  dbusMenuToBarMenus,
  formatDbusShortcut,
  openDbusMenuSession,
  parseDbusMenuNode,
  stripMnemonic,
} from './dbusmenu.js';
export { formatGtkAccel, gtkMenusToBarMenus, openGtkMenuSession } from './gtkmenu.js';

export interface AppMenuService {
  /** Global menu bar items for the given compositor window id (empty if none advertised). */
  readonly menus: (windowId: number) => readonly BarMenu[];
  readonly subscribe: (listener: () => void) => () => void;
  readonly stop: () => void;
}

export interface OpenAppMenuOptions {
  readonly bus: DBusConnection;
  readonly compositor: Pick<Compositor, 'state' | 'subscribe'>;
  readonly report?: (message: string) => void;
}

const EMPTY: readonly BarMenu[] = [];

const targetKey = (target: ClientAppMenu): string =>
  `${target.kind}\0${target.service}\0${target.path}\0${target.appPath ?? ''}\0${target.windowPath ?? ''}`;

/**
 * Unified global application menu service for YuzuOS:
 * - Exports `com.canonical.AppMenu.Registrar` for X11/Qt/Chromium/Electron apps.
 * - Reads Wayland `org_kde_kwin_appmenu` and X11 `_KDE_NET_WM_APPMENU_*` / `_GTK_MENUBAR_OBJECT_PATH`
 *   targets reported by `kgx_compositor`.
 * - Tracks the focused window and streams live `BarMenu[]` into the top Menu Bar.
 */
export async function openAppMenu({
  bus,
  compositor,
  report,
}: OpenAppMenuOptions): Promise<AppMenuService> {
  let registrar: AppMenuRegistrar | undefined;
  try {
    registrar = await openAppMenuRegistrar(bus, report);
  } catch (error) {
    report?.(`AppMenu registrar: ${String(error)}`);
  }

  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of listeners) listener();
  };

  let activeWindowId: number | null = null;
  let activeKey: string | null = null;
  let activeSession: LiveMenuSession | null = null;

  const targetOf = (window: ClientWindowState): ClientAppMenu | undefined => {
    if (window.appMenu) return window.appMenu;
    if (window.x11WindowId !== undefined) {
      const reg = registrar?.forWindow(window.x11WindowId);
      if (reg) return { kind: 'dbusmenu', service: reg.service, path: reg.path };
    }
    return undefined;
  };

  const sync = (): void => {
    const focused = compositor.state().windows.find((window) => window.focused);
    if (!focused) {
      if (activeSession) {
        activeSession.stop();
        activeSession = null;
        activeWindowId = null;
        activeKey = null;
        notify();
      }
      return;
    }
    const target = targetOf(focused);
    if (!target) {
      if (activeSession || activeWindowId !== focused.id) {
        activeSession?.stop();
        activeSession = null;
        activeWindowId = focused.id;
        activeKey = null;
        notify();
      }
      return;
    }
    const nextKey = `${focused.id}\0${targetKey(target)}`;
    if (nextKey === activeKey) return;
    activeSession?.stop();
    activeWindowId = focused.id;
    activeKey = nextKey;
    activeSession =
      target.kind === 'gtk'
        ? openGtkMenuSession({
            bus,
            service: target.service,
            path: target.path,
            ...(target.appPath === undefined ? {} : { appPath: target.appPath }),
            ...(target.windowPath === undefined ? {} : { windowPath: target.windowPath }),
            onChange: notify,
            ...(report ? { report } : {}),
          })
        : openDbusMenuSession({
            bus,
            service: target.service,
            path: target.path,
            onChange: notify,
            ...(report ? { report } : {}),
          });
    notify();
  };

  const unsubCompositor = compositor.subscribe(sync);
  const unsubRegistrar = registrar?.subscribe(sync);
  sync();

  return {
    menus: (windowId) =>
      windowId === activeWindowId && activeSession ? activeSession.menus() : EMPTY,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    stop: () => {
      unsubCompositor();
      unsubRegistrar?.();
      activeSession?.stop();
      activeSession = null;
      activeWindowId = null;
      activeKey = null;
      registrar?.stop();
      listeners.clear();
    },
  };
}
