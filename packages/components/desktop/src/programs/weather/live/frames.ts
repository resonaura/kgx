/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';

/** False for a window that is behind another one: its sky moves on, but costs half as much. */
export const LivelyContext = React.createContext(true);

/** True when a window is fully occluded, minimized, or off-screen: stops frame loops entirely. */
export const PausedContext = React.createContext(false);

/** For drawing, which must stop completely when occluded without remounting on focus. */
export function usePaused(): React.RefObject<boolean> {
  const paused = React.useContext(PausedContext);
  const ref = React.useRef(paused);
  ref.current = paused;
  return ref;
}

/** For drawing, which must not begin anew when the window comes to the front. */
export function useLively(): React.RefObject<boolean> {
  const lively = React.useContext(LivelyContext);
  const ref = React.useRef(lively);
  ref.current = lively;
  return ref;
}

interface ScheduledTask {
  readonly draw: (nowMs: number) => number;
  readonly lively: { readonly current: boolean };
  readonly paused: { readonly current: boolean } | undefined;
  nextAt: number;
}

const tasks = new Set<ScheduledTask>();
let hubTimer: ReturnType<typeof setTimeout> | undefined;
let hubFrame: number | undefined;

function clearHub(): void {
  if (hubTimer !== undefined) {
    clearTimeout(hubTimer);
    hubTimer = undefined;
  }
  if (hubFrame !== undefined && typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(hubFrame);
    hubFrame = undefined;
  }
}

function isHidden(paused?: { readonly current: boolean }): boolean {
  return (typeof document !== 'undefined' && Boolean(document.hidden)) || paused?.current === true;
}

/**
 * Shared frame hub: steps all due Weather layers (sky, stars, rain/snow, radar) inside ONE
 * synchronized tick so the compositor uploads & re-blurs glass cards once instead of 3-4x staggered.
 */
function pumpHub(): void {
  hubTimer = undefined;
  hubFrame = undefined;
  if (tasks.size === 0) return;
  const now = Date.now();
  let earliest = Infinity;
  // Snapshot allows tasks to unsubscribe safely during draw.
  const snapshot = [...tasks];
  for (const task of snapshot) {
    if (!tasks.has(task) || isHidden(task.paused)) continue;
    if (now >= task.nextAt - 8) {
      const requested = task.draw(now);
      const delay = Math.max(16, task.lively.current ? requested : Math.max(800, requested * 8));
      task.nextAt = now + Math.max(0, delay - 8);
    }
    if (task.nextAt < earliest) earliest = task.nextAt;
  }
  if (!Number.isFinite(earliest)) return;
  const hasRaf = typeof globalThis.requestAnimationFrame === 'function';
  const wait = Math.max(0, earliest - Date.now());
  hubTimer = setTimeout(() => {
    hubTimer = undefined;
    if (hasRaf) {
      hubFrame = globalThis.requestAnimationFrame(pumpHub);
    } else {
      pumpHub();
    }
  }, wait);
}

function scheduleHub(): void {
  if (hubTimer !== undefined || hubFrame !== undefined || tasks.size === 0) return;
  pumpHub();
}

/**
 * Draws again and again until it is stopped. `draw` tells after how many milliseconds it wants to be
 * called next. All active layers synchronize onto the shared Weather frame hub.
 */
export function startFrames(
  draw: (nowMs: number) => number,
  lively: { readonly current: boolean },
  paused?: { readonly current: boolean },
): () => void {
  const task: ScheduledTask = { draw, lively, paused, nextAt: 0 };
  tasks.add(task);

  const onVisibility = (): void => {
    if (!isHidden(paused)) {
      task.nextAt = 0;
      clearHub();
      scheduleHub();
    }
  };
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (!isHidden(paused)) {
    const first = draw(Date.now());
    const delay = Math.max(16, lively.current ? first : Math.max(800, first * 8));
    task.nextAt = Date.now() + Math.max(0, delay - 8);
    clearHub();
    scheduleHub();
  }
  return () => {
    tasks.delete(task);
    if (tasks.size === 0) clearHub();
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}
