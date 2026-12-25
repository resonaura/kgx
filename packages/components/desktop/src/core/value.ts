/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from './ports.js';

/** A state in memory that tells when it changes. */
export interface Value<State> extends Port<State> {
  readonly set: (change: (state: State) => State) => void;
}

export function createValue<State>(initial: State): Value<State> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (change) => {
      const next = change(state);
      if (next === state) return;
      state = next;
      for (const listener of listeners) listener();
    },
  };
}
