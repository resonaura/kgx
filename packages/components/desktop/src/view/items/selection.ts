/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import type { Rect, Screen } from '@kgx/spaces';
import { createValue } from '../../core/value.js';
import type { DesktopEntry } from './list.js';

export function geometry(screen: Screen, size: number) {
  const { frame, insets: room } = screen;
  const width = Math.max(112, size + 42),
    height = size + 56;
  const rows = Math.max(1, Math.floor((frame.height - room.top - room.bottom - 20) / height));
  const cols = Math.max(1, Math.floor((frame.width - room.left - room.right - 20) / width));
  const cell = (index: number) => ({
    x: frame.x + frame.width - room.right - 10 - width * (1 + Math.floor(index / rows)),
    y: frame.y + room.top + 8 + height * (index % rows),
    width,
    height,
  });
  return { rows, limit: rows * cols, cell };
}

export function intersects(rect: Rect, cell: Rect) {
  const inset = Math.min(17, cell.width * 0.14);
  return (
    rect.x + rect.width >= cell.x + inset &&
    rect.x <= cell.x + cell.width - inset &&
    rect.y + rect.height >= cell.y + 3 &&
    rect.y <= cell.y + cell.height - 12
  );
}

export function useMarquee(
  items: readonly DesktopEntry[],
  cell: (i: number) => Rect,
  selection: readonly string[],
  select: (ids: readonly string[]) => void,
) {
  const drag = React.useRef<{
    id: number;
    x: number;
    y: number;
    prior: readonly string[];
    applied: readonly string[];
    extend: boolean;
  } | null>(null);
  // Pointer motion repaints the band alone until an icon crosses its edge.
  const [band] = React.useState(() => createValue<Rect | undefined>(undefined));
  const draw = (rect?: Rect) => band.set(() => rect);
  const moved = React.useRef(false);
  const move = (event: HostSurfacePointerEvent) => {
    const start = drag.current;
    if (!start || event.pointerId !== start.id) return;
    const x = event.clientX,
      y = event.clientY;
    const width = Math.abs(x - start.x),
      height = Math.abs(y - start.y);
    if (!moved.current && width + height < 4) return;
    moved.current = true;
    const next = { x: Math.min(x, start.x), y: Math.min(y, start.y), width, height };
    draw(next);
    const ids = new Set(start.extend ? start.prior : []);
    items.forEach((item, i) => {
      if (intersects(next, cell(i))) {
        if (ids.has(item.id)) ids.delete(item.id);
        else ids.add(item.id);
      }
    });
    // The host may keep the down-time callbacks throughout pointer capture.
    if (ids.size !== start.applied.length || start.applied.some((id) => !ids.has(id))) {
      start.applied = [...ids];
      select(start.applied);
    }
  };
  return {
    band,
    moved,
    bindings: {
      onPointerDownEvent: (event: HostSurfacePointerEvent) => {
        if (event.button !== 0 || event.pointerType === 'touch') return;
        event.setPointerCapture();
        moved.current = false;
        const extend = Boolean(event.shiftKey || event.ctrlKey || event.metaKey);
        drag.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          prior: selection,
          applied: extend ? selection : [],
          extend,
        };
        if (!extend) select([]);
      },
      onPointerMoveEvent: move,
      onPointerCancel: () => {
        if (drag.current) select(drag.current.prior);
        drag.current = null;
        draw(undefined);
      },
      onPointerUpEvent: (event: HostSurfacePointerEvent) => {
        if (event.pointerId !== drag.current?.id) return;
        move(event);
        drag.current = null;
        draw(undefined);
        if (event.hasPointerCapture()) event.releasePointerCapture();
      },
    },
  };
}
