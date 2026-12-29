/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { TIME_LOCALE } from '../../src/locale/state.js';
import type { ShortcutsHost } from '../../src/programs/shortcuts/index.js';
import type { Step } from '../../src/programs/shortcuts/library/types.js';
import type { Order } from '../../src/programs/shortcuts/shell/orders.js';

export const LOCALE = { ...TIME_LOCALE, preferredLanguages: ['en-US'] };

/** A computer that writes down what is asked of it. */
export function computer(more: Partial<ShortcutsHost> = {}) {
  const orders: Order[] = [];
  const files = new Map<string, Uint8Array>();
  let copied: string | null = null;
  const host: ShortcutsHost = {
    locale: () => LOCALE,
    order: async (order) => {
      orders.push(order);
      return order.do === 'battery' ? '80' : '';
    },
    ask: async () => ({ action: null, values: {} }),
    clipboard: { read: async () => copied, write: (text) => void (copied = text) },
    files: {
      read: async (path) => files.get(path) ?? Promise.reject(new Error(`No ${path}`)),
      write: async (path, bytes) => {
        files.set(path, bytes);
        return path;
      },
      pick: async () => [...files.keys()],
      save: async (name, bytes) => {
        files.set(name, bytes);
        return name;
      },
    },
    web: async () => ({ status: 200, mime: 'application/json', bytes: new Uint8Array() }),
    openLink: () => undefined,
    key: { read: async () => null, keep: async () => undefined },
    apps: () => [],
    networks: () => [],
    devices: () => [],
    sounds: () => [],
    ...more,
  };
  return { host, orders, files };
}

export const step = (
  id: string,
  action: string,
  values: Step['values'] = {},
  more: Pick<Step, 'block' | 'part'> = {},
): Step => ({ id, action, values, ...more });
