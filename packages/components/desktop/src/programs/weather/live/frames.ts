/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';

/** False for a window that is behind another one: its sky moves on, but costs half as much. */
export const LivelyContext = React.createContext(true);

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
): () => void {
  const { requestAnimationFrame, cancelAnimationFrame } = globalThis;
  let frame: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = (ms: number): void => {
    timer = setTimeout(
      () => {
        if (typeof requestAnimationFrame === 'function') frame = requestAnimationFrame(tick);
        else tick();
      },
      // The frame of the display that follows takes some of the time.
      Math.max(0, (lively.current ? ms : ms * 2) - 8),
    );
  };
  const tick = (): void => wait(draw(Date.now()));
  wait(draw(Date.now()));
  return () => {
    clearTimeout(timer);
    if (frame !== undefined) cancelAnimationFrame?.(frame);
  };
}
