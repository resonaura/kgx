/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createSystemMenus, type SystemMenusPort } from '@kgx/desktop';
import type { SystemMenuEntry } from '@kgx/host';
import type { Compositor } from '@kgx/spaces';
import type { IpcService } from '@kgx/yuzu-host';
import {
  SYSTEM_MENU_CLOSED_TOPIC,
  SYSTEM_MENU_CLOSE_TOPIC,
  SYSTEM_MENU_OPEN_TOPIC,
  SYSTEM_MENU_SELECT_TOPIC,
} from '../../host/context-menu.js';

function parseEntries(raw: unknown): SystemMenuEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const out: SystemMenuEntry[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null;
    const type = Reflect.get(item, 'type');
    if (type === 'separator') {
      out.push({ type: 'separator' });
      continue;
    }
    if (type === 'label') {
      const label = Reflect.get(item, 'label');
      if (typeof label !== 'string') return null;
      out.push({ type: 'label', label });
      continue;
    }
    const id = Reflect.get(item, 'id');
    const label = Reflect.get(item, 'label');
    if (typeof id !== 'string' || typeof label !== 'string') return null;
    const iconName = Reflect.get(item, 'iconName');
    const checked = Reflect.get(item, 'checked');
    const shortcut = Reflect.get(item, 'shortcut');
    const destructive = Reflect.get(item, 'destructive');
    const disabled = Reflect.get(item, 'disabled');
    const rawSub = Reflect.get(item, 'submenu');
    const submenu = rawSub !== undefined ? parseEntries(rawSub) : undefined;
    if (rawSub !== undefined && !submenu) return null;
    out.push({
      type: 'item',
      id,
      label,
      ...(typeof iconName === 'string' && iconName.length > 0 ? { iconName } : {}),
      ...(typeof checked === 'boolean' ? { checked } : {}),
      ...(typeof shortcut === 'string' ? { shortcut } : {}),
      ...(destructive === true ? { destructive: true } : {}),
      ...(disabled === true ? { disabled: true } : {}),
      ...(submenu ? { submenu } : {}),
    });
  }
  return out;
}

/** Receives context-menu IPC requests from bundled `.app` processes and feeds `ports.systemMenus`. */
export function openSystemMenus(
  ipc: Pick<IpcService, 'on' | 'send'>,
  compositor: Pick<Compositor, 'state' | 'subscribe'>,
): { readonly port: SystemMenusPort; readonly stop: () => void } {
  const port = createSystemMenus();

  const stopOpen = ipc.on(SYSTEM_MENU_OPEN_TOPIC, (message) => {
    const data = message.data;
    if (typeof data !== 'object' || data === null) return;
    const id = Reflect.get(data, 'id');
    const ariaLabel = Reflect.get(data, 'ariaLabel');
    const rawPoint = Reflect.get(data, 'point');
    const rawKind = Reflect.get(data, 'windowKind');
    const entries = parseEntries(Reflect.get(data, 'items'));
    if (
      typeof id !== 'string' ||
      typeof ariaLabel !== 'string' ||
      typeof rawPoint !== 'object' ||
      rawPoint === null ||
      !entries
    ) {
      return;
    }
    const x = Reflect.get(rawPoint, 'x');
    const y = Reflect.get(rawPoint, 'y');
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
      return;
    }
    const from = message.from;
    const windowKind = rawKind === 'dialog' ? 'dialog' : 'main';
    port.present({
      id,
      appId: from,
      windowKind,
      ariaLabel,
      point: { x, y },
      items: entries,
      onSelect: (entryId) => {
        void ipc.send(from, SYSTEM_MENU_SELECT_TOPIC, { id, entryId }).catch(() => undefined);
      },
      onClose: () => {
        void ipc.send(from, SYSTEM_MENU_CLOSED_TOPIC, { id }).catch(() => undefined);
      },
    });
  });

  const stopClose = ipc.on(SYSTEM_MENU_CLOSE_TOPIC, (message) => {
    const data = message.data;
    if (typeof data !== 'object' || data === null) return;
    const id = Reflect.get(data, 'id');
    if (typeof id === 'string') port.cancel(id);
  });

  const stopComp = compositor.subscribe(() => {
    const active = port.state();
    if (!active) return;
    const alive = compositor
      .state()
      .windows.some(
        (w) => w.appId === active.appId || w.appId === `${active.appId}.dialog`,
      );
    if (!alive) port.cancel(active.id);
  });

  return {
    port,
    stop: () => {
      stopOpen();
      stopClose();
      stopComp();
      port.dismiss();
    },
  };
}
