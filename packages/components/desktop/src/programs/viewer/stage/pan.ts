/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import type { HostSurfacePointerEvent, KgxScrollHandle } from '@kgx/host';

export function panTo(scroll: KgxScrollHandle, left: number, top: number): void {
  scroll.scrollTo({
    left: Math.max(0, Math.min(scroll.scrollWidth - scroll.clientWidth, left)),
    top: Math.max(0, Math.min(scroll.scrollHeight - scroll.clientHeight, top)),
    behavior: 'instant',
  });
}

export function usePan(
  scroll: React.RefObject<KgxScrollHandle | null>,
  key: string | null,
  enabled: boolean,
) {
  const held = React.useRef<{ x: number; y: number } | null>(null);
  React.useLayoutEffect(() => {
    held.current = null;
  }, [key, enabled]);
  return enabled
    ? {
        onPointerDownEvent: (event: HostSurfacePointerEvent) => {
          const node = scroll.current;
          if (event.button !== 0 || !node) return;
          event.setPointerCapture();
          held.current = { x: event.clientX + node.scrollLeft, y: event.clientY + node.scrollTop };
        },
        onPointerMoveEvent: (event: HostSurfacePointerEvent) => {
          if (!held.current || !scroll.current) return;
          panTo(scroll.current, held.current.x - event.clientX, held.current.y - event.clientY);
        },
        onPointerUpEvent: (event: HostSurfacePointerEvent) => {
          if (held.current) event.releasePointerCapture();
          held.current = null;
        },
        onPointerCancel: () => {
          held.current = null;
        },
      }
    : {};
}
