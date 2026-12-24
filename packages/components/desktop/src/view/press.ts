/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';

export interface Travel {
  readonly dx: number;
  readonly dy: number;
  /** Where the press began in what was pressed. */
  readonly x: number;
  readonly y: number;
}

interface Steps {
  readonly onPress: () => void;
  readonly onMove?: (travel: Travel) => void;
  /** After a drag; `null` when it was taken away. */
  readonly onEnd?: (travel: Travel | null) => void;
}

interface Hold {
  readonly id: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly x: number;
  readonly y: number;
  moving: boolean;
}

/** A press, or a drag from a few points on. The handlers stay the same between renders. */
export function usePress(steps: Steps) {
  const live = React.useRef(steps);
  React.useLayoutEffect(() => {
    live.current = steps;
  });
  const held = React.useRef<Hold | null>(null);
  return React.useMemo(() => {
    const travel = (hold: Hold, event: HostSurfacePointerEvent): Travel => ({
      dx: event.clientX - hold.clientX,
      dy: event.clientY - hold.clientY,
      x: hold.x,
      y: hold.y,
    });
    const finish = (event: HostSurfacePointerEvent | null): void => {
      const hold = held.current;
      held.current = null;
      if (hold?.moving) live.current.onEnd?.(event && travel(hold, event));
      else if (hold && event) live.current.onPress();
    };
    return {
      onPointerDownEvent: (event: HostSurfacePointerEvent) => {
        if (event.button !== 0) return;
        const { clientX, clientY, rect } = event;
        const inside = { x: clientX - rect.left, y: clientY - rect.top };
        held.current = { id: event.pointerId, clientX, clientY, ...inside, moving: false };
      },
      onPointerMoveEvent: (event: HostSurfacePointerEvent) => {
        const hold = held.current;
        if (!hold || hold.id !== event.pointerId || !live.current.onMove) return;
        const now = travel(hold, event);
        if (!hold.moving && Math.hypot(now.dx, now.dy) < 5) return;
        if (!hold.moving) event.setPointerCapture();
        hold.moving = true;
        live.current.onMove(now);
      },
      onPointerUpEvent: finish,
      onPointerCancel: () => finish(null),
    };
  }, []);
}
