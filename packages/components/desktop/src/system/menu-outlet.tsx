/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { SystemMenuHost, SystemMenuRequest } from '@kgx/host';
import { px } from '@kgx/ir';
import { FRAME } from '@kgx/shell';
import {
  composeStyles,
  hydrateSystemMenuEntries,
  MenuCardRows,
  MenuLayer,
  SkinRim,
  SystemMenuHostProvider,
  useKgxUi,
  useMenuSurfaceStyle,
} from '@kgx/ui';
import { usePortSelector, useShell, useShellSelector } from '../view/context.js';
import type { ActiveSystemMenu, SystemMenusPort } from './menus.js';

const NOOP_SUBSCRIBE = (): (() => void) => () => undefined;
const READ_NULL = (): SystemMenuRequest | null => null;

class DesktopMenuStore {
  private current: SystemMenuRequest | null = null;
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  readonly state = (): SystemMenuRequest | null => this.current;

  readonly host: SystemMenuHost = {
    open: (request) => {
      const prev = this.current;
      this.current = request;
      this.emit();
      if (prev && prev.id !== request.id) prev.onClose();
    },
    close: (id) => {
      if (!this.current || this.current.id !== id) return;
      this.current = null;
      this.emit();
    },
  };

  readonly select = (id: string, entryId: string): void => {
    if (!this.current || this.current.id !== id) return;
    const chosen = this.current;
    this.current = null;
    this.emit();
    chosen.onSelect(entryId);
  };

  readonly dismiss = (id: string): void => {
    if (!this.current || this.current.id !== id) return;
    const prev = this.current;
    this.current = null;
    this.emit();
    prev.onClose();
  };

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

const DesktopMenuStoreContext = React.createContext<DesktopMenuStore | null>(null);

/** Provides the top-level desktop context menu host so in-process app menus are never clipped. */
export function DesktopSystemMenuProvider({
  children,
}: {
  readonly children: React.ReactNode;
}): React.ReactElement {
  const [store] = React.useState(() => new DesktopMenuStore());
  return (
    <DesktopMenuStoreContext.Provider value={store}>
      <SystemMenuHostProvider host={store.host}>{children}</SystemMenuHostProvider>
    </DesktopMenuStoreContext.Provider>
  );
}

interface ResolvedMenu {
  readonly id: string;
  readonly ariaLabel: string;
  readonly point: { readonly x: number; readonly y: number };
  readonly items: ActiveSystemMenu['items'];
  readonly onSelect: (entryId: string) => void;
  readonly onClose: () => void;
}

function useRemoteSystemMenu(port: SystemMenusPort | undefined): ActiveSystemMenu | null {
  const fallback = React.useMemo(
    () => ({ subscribe: NOOP_SUBSCRIBE, state: () => null as ActiveSystemMenu | null }),
    [],
  );
  return usePortSelector(port ?? fallback, (state) => state);
}

/** Renders active in-process or out-of-process `.app` context menus above every window. */
export const DesktopMenuOutlet = React.memo(
  function DesktopMenuOutlet(): React.ReactElement | null {
    const store = React.useContext(DesktopMenuStoreContext);
    const shell = useShell();
    const ctx = useKgxUi();
    const local = React.useSyncExternalStore(
      store ? store.subscribe : NOOP_SUBSCRIBE,
      store ? store.state : READ_NULL,
      store ? store.state : READ_NULL,
    );
    const remotePort = shell.ports.systemMenus;
    const remote = useRemoteSystemMenu(remotePort);
    const desktop = useShellSelector((state) => state.desktop);
    const clients = usePortSelector(shell.ports.windows, ({ windows }) => windows);

    const active = React.useMemo<ResolvedMenu | null>(() => {
      if (local && store) {
        return {
          id: local.id,
          ariaLabel: local.ariaLabel,
          point: local.point,
          items: local.items,
          onSelect: (entryId) => store.select(local.id, entryId),
          onClose: () => store.dismiss(local.id),
        };
      }
      if (remote && remotePort) {
        const clientById = new Map(clients.map((c) => [c.id, c]));
        const matches = (winId: number, strictKind: boolean): boolean => {
          const w = desktop.windows[winId];
          if (!w || w.minimized) return false;
          const client = clientById.get(winId);
          const ownerMatch =
            w.app === remote.appId ||
            client?.appId === remote.appId ||
            (remote.windowKind === 'dialog' && client?.appId === `${remote.appId}.dialog`);
          if (!ownerMatch) return false;
          if (!strictKind || !remote.windowKind) return true;
          const isDialog = Boolean(
            client?.appId?.endsWith('.dialog') || client?.note || client?.parent !== undefined,
          );
          return remote.windowKind === 'dialog' ? isDialog : !isDialog;
        };
        let winId: number | undefined;
        if (desktop.focused !== null && matches(desktop.focused, true)) {
          winId = desktop.focused;
        }
        if (winId === undefined) {
          for (let i = desktop.order.length - 1; i >= 0; i -= 1) {
            if (matches(desktop.order[i]!, true)) {
              winId = desktop.order[i]!;
              break;
            }
          }
        }
        if (winId === undefined) {
          for (let i = desktop.order.length - 1; i >= 0; i -= 1) {
            if (matches(desktop.order[i]!, false)) {
              winId = desktop.order[i]!;
              break;
            }
          }
        }
        const win = winId !== undefined ? desktop.windows[winId] : undefined;
        const client = winId !== undefined ? clientById.get(winId) : undefined;
        const full =
          win !== undefined &&
          desktop.spaces.some((space) => space.id === win.space && space.kind === 'full');
        const titleOffset = client?.wantsFrame && !full ? FRAME.title : 0;
        const point = win
          ? { x: Math.round(win.rect.x + remote.point.x), y: Math.round(win.rect.y + titleOffset + remote.point.y) }
          : remote.point;
        return {
          id: remote.id,
          ariaLabel: remote.ariaLabel,
          point,
          items: remote.items,
          onSelect: (entryId) => remotePort.select(remote.id, entryId),
          onClose: () => remotePort.dismiss(remote.id),
        };
      }
      return null;
    }, [clients, desktop.focused, desktop.order, desktop.spaces, desktop.windows, local, remote, remotePort, store]);

    const lastRef = React.useRef<ResolvedMenu | null>(null);
    if (active) lastRef.current = active;
    const { shown, surfaceStyle, skin, retro, radius } = useMenuSurfaceStyle(active !== null, 0.86);
    const rendered = active ?? lastRef.current;

    React.useEffect(() => {
      if (!active) return undefined;
      const unsub = ctx.host.subscribeEscape?.(() => active.onClose());
      return () => void unsub?.();
    }, [active, ctx.host]);

    const entries = React.useMemo(
      () => (rendered ? hydrateSystemMenuEntries(rendered.items, rendered.onSelect) : []),
      [rendered],
    );

    if (!shown || !rendered) return null;

    return (
      <MenuLayer
        point={rendered.point}
        closing={active === null}
        onOpenChange={(next) => {
          if (!next) rendered.onClose();
        }}
        style={composeStyles(surfaceStyle, {
          layout: {
            maxHeight: px(Math.max(120, ctx.viewport.height - 16)),
            overflow: 'auto',
          },
        })}
      >
        <MenuCardRows
          items={entries}
          ariaLabel={rendered.ariaLabel}
          onClose={rendered.onClose}
          onChoose={(item) => item.onSelect?.()}
        />
        {!retro && !ctx.viewport.reducedTransparency && (
          <SkinRim skin={skin} preset="panel" radiusPx={radius} opacity={0.68} />
        )}
      </MenuLayer>
    );
  },
);
