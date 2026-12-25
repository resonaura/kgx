/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { StorePort } from './ports.js';
import { createValue, type Value } from './value.js';

export interface Timer {
  readonly id: string;
  readonly title: string;
  readonly ends: number;
}

export interface Timers extends Value<readonly Timer[]> {
  readonly start: (ms: number, title: string) => void;
  readonly cancel: (id: string) => void;
  readonly stop: () => void;
}

const LONGEST_WAIT = 2 ** 31 - 1;

const isTimer = (value: unknown): value is Timer =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'string' &&
  'title' in value &&
  typeof value.title === 'string' &&
  'ends' in value &&
  typeof value.ends === 'number' &&
  Number.isFinite(value.ends);

function read(text: string | null): readonly Timer[] {
  if (text === null) return [];
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value.filter(isTimer) : [];
  } catch {
    // A timer that cannot be read would have ended soon in any case.
    return [];
  }
}

/** Timers that outlive the shell: one that ended while it was away rings when it is back. */
export function openTimers(
  store: StorePort,
  ring: (timer: Timer) => void,
  now: () => number = Date.now,
): Timers {
  const value = createValue(read(store.load()));
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const wait = (): void => {
    clearTimeout(waiting);
    const next = Math.min(...value.state().map(({ ends }) => ends));
    if (!Number.isFinite(next)) return;
    waiting = setTimeout(check, Math.min(LONGEST_WAIT, Math.max(0, next - now())));
  };
  const set = (change: (timers: readonly Timer[]) => readonly Timer[]): void => {
    value.set(change);
    store.save(JSON.stringify(value.state()));
    wait();
  };
  const check = (): void => {
    const over = value.state().filter(({ ends }) => ends <= now());
    if (over.length === 0) return wait();
    set((timers) => timers.filter((timer) => !over.includes(timer)));
    for (const timer of over) ring(timer);
  };
  wait();
  return {
    ...value,
    start: (ms, title) => {
      const id = `${now().toString(36)}-${value.state().length}`;
      set((timers) => [...timers, { id, title, ends: now() + ms }]);
    },
    cancel: (id) => set((timers) => timers.filter((timer) => timer.id !== id)),
    stop: () => clearTimeout(waiting),
  };
}
