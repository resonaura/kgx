/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { ModelWindow } from '@kgx/spaces';

/** How long a minimised window is still drawn, on its way to the dock. */
export const MINIMIZE_LEAVE_MS = 320;
/** How long a closed window stays mounted while it scales down and fades out. */
export const CLOSE_LEAVE_MS = 220;

export type LeavingKind = 'dock' | 'close';

export interface LeavingWindow {
  readonly window: ModelWindow;
  readonly kind: LeavingKind;
  /** Remembered stack index so a closing window fades out from where it sat. */
  readonly z: number;
}

interface ActiveLeaving extends LeavingWindow {
  readonly expiresAt: number;
}

const EMPTY_LEAVING: ReadonlyMap<number, LeavingWindow> = new Map();
const EMPTY_IDS: ReadonlySet<number> = new Set();

/**
 * Retains windows that have just been minimised (`'dock'`) or closed (`'close'`) synchronously on
 * the very render the transition occurs so `<DesktopWindow>` never unmounts before its exit spring
 * runs. Each window owns its own timer so rapid closes never cut off an earlier animation.
 */
export function useLeaving(
  windows: Readonly<Record<number, ModelWindow>>,
  order: readonly number[],
): ReadonlyMap<number, LeavingWindow> {
  const [, bump] = React.useReducer((n: number) => n + 1, 0);
  const stateRef = React.useRef<{
    prevWindows: Readonly<Record<number, ModelWindow>>;
    prevOrder: readonly number[];
    active: Map<number, ActiveLeaving>;
    snapshot: ReadonlyMap<number, LeavingWindow>;
  }>({
    prevWindows: windows,
    prevOrder: order,
    active: new Map(),
    snapshot: EMPTY_LEAVING,
  });
  const timersRef = React.useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const state = stateRef.current;
  if (state.prevWindows !== windows) {
    const prev = state.prevWindows;
    const prevOrder = state.prevOrder;
    state.prevWindows = windows;
    state.prevOrder = order;

    let changed = false;
    const now = Date.now();

    // Newly minimised windows stay mounted in place while shrinking toward the dock.
    for (const win of Object.values(windows)) {
      if (win.minimized && prev[win.id]?.minimized === false) {
        const z = Math.max(2, (order.indexOf(win.id) + 1) * 2);
        state.active.set(win.id, {
          window: win,
          kind: 'dock',
          z,
          expiresAt: now + MINIMIZE_LEAVE_MS,
        });
        changed = true;
      } else if (!win.minimized && state.active.has(win.id)) {
        state.active.delete(win.id);
        changed = true;
      }
    }

    // Closed (non-minimised) windows stay mounted from their last snapshot while fading out.
    for (const prevWin of Object.values(prev)) {
      if (!prevWin.minimized && windows[prevWin.id] === undefined) {
        const idx = prevOrder.indexOf(prevWin.id);
        const z = Math.max(2, ((idx >= 0 ? idx : prevOrder.length) + 1) * 2);
        state.active.set(prevWin.id, {
          window: prevWin,
          kind: 'close',
          z,
          expiresAt: now + CLOSE_LEAVE_MS,
        });
        changed = true;
      }
    }

    if (changed) {
      state.snapshot = state.active.size === 0 ? EMPTY_LEAVING : new Map(state.active);
    }
  }

  React.useEffect(() => {
    const timers = timersRef.current;
    const active = stateRef.current.active;

    for (const [id, timer] of timers) {
      if (!active.has(id)) {
        clearTimeout(timer);
        timers.delete(id);
      }
    }

    const now = Date.now();
    for (const [id, entry] of active) {
      if (timers.has(id)) continue;
      const delay = Math.max(0, entry.expiresAt - now);
      const timer = setTimeout(() => {
        timers.delete(id);
        if (!stateRef.current.active.delete(id)) return;
        stateRef.current.snapshot =
          stateRef.current.active.size === 0 ? EMPTY_LEAVING : new Map(stateRef.current.active);
        bump();
      }, delay);
      timers.set(id, timer);
    }
  }, [windows, order]);

  React.useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  return state.snapshot;
}

/**
 * Returns window IDs that transitioned from `minimized: true` to `false` on this render so their
 * freshly mounted `<DesktopWindow>` animates smoothly up from the Dock.
 */
export function useRestoringFromDock(
  windows: Readonly<Record<number, ModelWindow>>,
): ReadonlySet<number> {
  const ref = React.useRef<{
    prev: Readonly<Record<number, ModelWindow>>;
    restored: ReadonlySet<number>;
  }>({ prev: windows, restored: EMPTY_IDS });

  if (ref.current.prev !== windows) {
    const prev = ref.current.prev;
    ref.current.prev = windows;
    let next: Set<number> | null = null;
    for (const win of Object.values(windows)) {
      if (!win.minimized && prev[win.id]?.minimized === true) {
        if (next === null) next = new Set();
        next.add(win.id);
      }
    }
    ref.current.restored = next ?? EMPTY_IDS;
  }

  return ref.current.restored;
}
