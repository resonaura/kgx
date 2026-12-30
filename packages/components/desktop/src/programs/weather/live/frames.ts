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

/**
 * Draws again and again until it is stopped. `draw` tells after how many milliseconds it wants to be
 * called next. The page sleeps in between, and a page that is not shown draws nothing.
 */
export function startFrames(
  draw: (nowMs: number) => number,
  lively: { readonly current: boolean },
  paused?: { readonly current: boolean },
): () => void {
  const { requestAnimationFrame, cancelAnimationFrame } = globalThis;
  let frame: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const isHidden = (): boolean =>
    (typeof document !== 'undefined' && Boolean(document.hidden)) || paused?.current === true;
  const clear = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (frame !== undefined) {
      cancelAnimationFrame?.(frame);
      frame = undefined;
    }
  };
  const wait = (ms: number): void => {
    if (stopped || isHidden()) return;
    timer = setTimeout(
      () => {
        timer = undefined;
        if (stopped || isHidden()) return;
        if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(tick);
        else tick();
      },
      // Unfocused windows update slowly so they do not constantly bust shell backdrop caches.
      Math.max(0, (lively.current ? ms : Math.max(800, ms * 8)) - 8),
    );
  };
  const tick = (): void => {
    frame = undefined;
    if (stopped || isHidden()) return;
    wait(draw(Date.now()));
  };
  const onVisibility = (): void => {
    if (stopped) return;
    if (isHidden()) clear();
    else tick();
  };
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisibility);
  }
  if (!isHidden()) wait(draw(Date.now()));
  return () => {
    stopped = true;
    clear();
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}
