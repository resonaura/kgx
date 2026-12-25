/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from '@kgx/desktop';
import type { TextStore } from '@kgx/yuzu-host/node';

/** The settings of all programs in one file. Only the shell writes it, so no two meet there. */
export function openTexts(store: StorePort, report: (message: string) => void): TextStore {
  const texts = new Map<string, string>();
  const saved = store.load();
  if (saved !== null) {
    try {
      const value: unknown = JSON.parse(saved);
      if (typeof value === 'object' && value !== null)
        for (const [key, text] of Object.entries(value))
          if (typeof text === 'string') texts.set(key, text);
    } catch (error) {
      report(`The settings of the programs are not read: ${String(error)}`);
    }
  }
  const save = (): void => store.save(JSON.stringify(Object.fromEntries(texts)));
  return {
    get: (key) => texts.get(key) ?? null,
    set: (key, text) => {
      texts.set(key, text);
      save();
    },
    delete: (key) => {
      if (texts.delete(key)) save();
    },
  };
}
