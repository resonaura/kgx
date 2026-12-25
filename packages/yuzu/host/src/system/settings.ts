/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Plain, SettingsService } from '../port/services.js';

/** Texts by their keys: the storage of a page, or a map. */
export interface TextStore {
  get(key: string): string | null;
  set(key: string, text: string): void;
  delete(key: string): void;
  /** Calls `listener` when another page changed a text; returns unsubscribe. */
  onChange?(listener: (key: string, text: string | null) => void): () => void;
}

export function memoryTexts(): TextStore {
  const texts = new Map<string, string>();
  return {
    get: (key) => texts.get(key) ?? null,
    set: (key, text) => void texts.set(key, text),
    delete: (key) => void texts.delete(key),
  };
}

type Listener = (key: string, value: Plain | undefined) => void;

function parse(text: string | null): Plain | undefined {
  if (text === null) return undefined;
  try {
    const value: Plain = JSON.parse(text);
    return value;
  } catch {
    // A text that is no value was not written here, and is as good as none.
    return undefined;
  }
}

/** The settings of all programs in one store, each under the name of its program. */
export class SettingsBook {
  private readonly listeners = new Map<string, Set<Listener>>();
  private readonly stop: (() => void) | undefined;

  constructor(private readonly store: TextStore) {
    this.stop = store.onChange?.((key, text) => {
      const cut = key.indexOf('/');
      if (cut > 0) this.tell(key.slice(0, cut), key.slice(cut + 1), parse(text));
    });
  }

  of(app: string): SettingsService {
    return {
      support: { supported: true },
      get: (key) => Promise.resolve(parse(this.store.get(`${app}/${key}`))),
      set: (key, value) =>
        new Promise((resolve) => {
          if (value === undefined) this.store.delete(`${app}/${key}`);
          else this.store.set(`${app}/${key}`, JSON.stringify(value));
          this.tell(app, key, value);
          resolve();
        }),
      onChange: (listener) => {
        const own = this.listeners.get(app) ?? new Set();
        this.listeners.set(app, own.add(listener));
        return () => void own.delete(listener);
      },
    };
  }

  dispose(): void {
    this.stop?.();
    this.listeners.clear();
  }

  private tell(app: string, key: string, value: Plain | undefined): void {
    for (const listener of this.listeners.get(app) ?? []) listener(key, value);
  }
}
