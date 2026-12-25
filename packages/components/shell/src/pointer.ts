/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';

export interface PointerSteps {
  readonly down: (event: HostSurfacePointerEvent) => void;
  readonly move: (event: HostSurfacePointerEvent) => void;
  readonly up: (event: HostSurfacePointerEvent) => void;
  readonly cancel: () => void;
  readonly leave?: () => void;
}

/**
 * Handlers that stay the same and call the steps of the last render. A host may keep the handlers
 * of the render in which the pointer went down until it is up, and a drag renders in between.
 */
export function usePointerHandlers(steps: PointerSteps) {
  const live = React.useRef(steps);
  React.useLayoutEffect(() => {
    live.current = steps;
  });
  return React.useMemo(
    () => ({
      onPointerDownEvent: (event: HostSurfacePointerEvent) => live.current.down(event),
      onPointerMoveEvent: (event: HostSurfacePointerEvent) => live.current.move(event),
      onPointerUpEvent: (event: HostSurfacePointerEvent) => live.current.up(event),
      onPointerCancel: () => live.current.cancel(),
      onPointerLeave: () => live.current.leave?.(),
    }),
    [],
  );
}

export const localPoint = ({
  clientX,
  clientY,
  rect,
}: Pick<HostSurfacePointerEvent, 'clientX' | 'clientY' | 'rect'>): {
  readonly x: number;
  readonly y: number;
} => ({ x: clientX - rect.left, y: clientY - rect.top });

/**
 * True for the press that comes with the end of a drag. A browser reports it after the pointer is up,
 * and the engine before that, while the drag is `busy`.
 */
export function useSwallow(busy: () => boolean): {
  readonly swallow: () => void;
  readonly swallowed: () => boolean;
} {
  const ended = React.useRef(false);
  const live = React.useRef(busy);
  React.useLayoutEffect(() => {
    live.current = busy;
  });
  return React.useMemo(
    () => ({
      swallow: () => {
        ended.current = true;
        setTimeout(() => {
          ended.current = false;
        }, 50);
      },
      swallowed: () => ended.current || live.current(),
    }),
    [],
  );
}
