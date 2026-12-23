/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { phaseOf, type Timer, type Timers } from './timers.js';

export interface TimersView {
  readonly timers: readonly Timer[];
  readonly now: number;
}

/**
 * The timers and the time to show them at. The screen is drawn again once a second, and only while
 * something runs: a kitchen with nothing on the stove wakes nobody.
 */
export function useTimers(source: Timers): TimersView {
  const timers = useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
  const [, tick] = useReducer((count: number) => count + 1, 0);
  const now = source.now();
  const running = timers.some((timer) => phaseOf(timer, now) === 'running');
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [running]);
  return { timers, now };
}
