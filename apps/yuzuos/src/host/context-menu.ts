/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SystemMenuEntry, SystemMenuHost, SystemMenuRequest } from '@kgx/host';
import type { IpcService, Plain } from '@kgx/yuzu-host';

function toPlainEntries(items: readonly SystemMenuEntry[]): Plain {
  return items.map((entry): Plain => {
    if (entry.type === 'separator') return { type: 'separator' };
    if (entry.type === 'label') return { type: 'label', label: entry.label };
    return {
      type: 'item',
      id: entry.id,
      label: entry.label,
      ...(entry.iconName !== undefined ? { iconName: entry.iconName } : {}),
      ...(entry.checked !== undefined ? { checked: entry.checked } : {}),
      ...(entry.shortcut !== undefined ? { shortcut: entry.shortcut } : {}),
      ...(entry.destructive !== undefined ? { destructive: entry.destructive } : {}),
      ...(entry.disabled !== undefined ? { disabled: entry.disabled } : {}),
      ...(entry.submenu !== undefined ? { submenu: toPlainEntries(entry.submenu) } : {}),
    };
  });
}

export const SYSTEM_MENU_OPEN_TOPIC = 'context-menu:open';
export const SYSTEM_MENU_CLOSE_TOPIC = 'context-menu:close';
export const SYSTEM_MENU_SELECT_TOPIC = 'context-menu:select';
export const SYSTEM_MENU_CLOSED_TOPIC = 'context-menu:closed';

export interface IpcSystemMenuHost extends SystemMenuHost {
  readonly dispose: () => void;
}

/**
 * Bridges `<ContextMenu>` inside an out-of-process `.app` to the YuzuOS shell over `ShellLink` IPC
 * so context menus render above every window without clipping to the app's Wayland surface.
 */
export function createIpcSystemMenuHost(
  ipc: Pick<IpcService, 'send' | 'on'>,
  appId: string,
  windowKind: 'main' | 'dialog',
): IpcSystemMenuHost {
  const pending = new Map<string, SystemMenuRequest>();
  let seq = 0;
  const keyMap = new Map<string, string>();

  const stopSelect = ipc.on(SYSTEM_MENU_SELECT_TOPIC, (message) => {
    const payload = message.data;
    if (typeof payload !== 'object' || payload === null) return;
    const id = Reflect.get(payload, 'id');
    const entryId = Reflect.get(payload, 'entryId');
    if (typeof id !== 'string' || typeof entryId !== 'string') return;
    const req = pending.get(id);
    if (!req) return;
    pending.delete(id);
    req.onSelect(entryId);
  });

  const stopClosed = ipc.on(SYSTEM_MENU_CLOSED_TOPIC, (message) => {
    const payload = message.data;
    if (typeof payload !== 'object' || payload === null) return;
    const id = Reflect.get(payload, 'id');
    if (typeof id !== 'string') return;
    const req = pending.get(id);
    if (!req) return;
    pending.delete(id);
    req.onClose();
  });

  const open = (request: SystemMenuRequest): void => {
    const prevKey = keyMap.get(request.id);
    if (prevKey) pending.delete(prevKey);
    const wireId = `${appId}:${windowKind}:${++seq}`;
    keyMap.set(request.id, wireId);
    pending.set(wireId, request);
    void ipc
      .send('shell', SYSTEM_MENU_OPEN_TOPIC, {
        id: wireId,
        appId,
        windowKind,
        ariaLabel: request.ariaLabel,
        point: { x: request.point.x, y: request.point.y },
        items: toPlainEntries(request.items),
      })
      .then((delivered) => {
        if (delivered === false && pending.delete(wireId)) {
          request.onClose();
        }
      })
      .catch(() => {
        if (pending.delete(wireId)) request.onClose();
      });
  };

  const close = (id: string): void => {
    const wireId = keyMap.get(id);
    if (!wireId) return;
    keyMap.delete(id);
    if (!pending.delete(wireId)) return;
    void ipc.send('shell', SYSTEM_MENU_CLOSE_TOPIC, { id: wireId }).catch(() => undefined);
  };

  const dispose = (): void => {
    stopSelect();
    stopClosed();
    for (const wireId of pending.keys()) {
      void ipc.send('shell', SYSTEM_MENU_CLOSE_TOPIC, { id: wireId }).catch(() => undefined);
    }
    pending.clear();
    keyMap.clear();
  };

  return { open, close, dispose };
}
