/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createContext, useContext, useMemo, useRef } from 'react';

/**
 * A press here belongs to the innermost thing under the finger, and nothing around it hears of
 * it. In a browser it goes on outwards, and components count on that: a trigger is a box around
 * a button of its own. So what is pressed tells what is around it.
 */
export const PressBubble = createContext<(() => void) | null>(null);

/** What a press does here and then around here, and the way for presses from inside to come. */
export function useBubble(
  own: (() => void) | undefined,
  stops: boolean | undefined,
): (() => void) | null {
  const outer = useContext(PressBubble);
  const latest = useRef({ own, outer, stops });
  latest.current = { own, outer, stops };
  const heard = Boolean(own) || stops || outer !== null;
  return useMemo(
    () =>
      heard
        ? () => {
            const { own: act, outer: next, stops: ends } = latest.current;
            act?.();
            if (!ends) next?.();
          }
        : null,
    [heard],
  );
}
