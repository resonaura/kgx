/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { usePointerHandlers, useSwallow } from '../pointer.js';
import { DOCK, DOCK_KEYS, dropIndex, movedTo, type DockSide, type DockSlot } from './geometry.js';
import type { DockMotion } from './motion.js';
import type { DockItem } from './tile.js';

/** How far a pressed pointer goes before the tile comes with it. */
const SLACK = 5;

interface Press {
  readonly pointerId: number;
  readonly id: string;
  readonly x: number;
  readonly y: number;
  dragging: boolean;
}

interface Drag {
  readonly order: readonly string[] | null;
  readonly carried: { readonly id: string; readonly out: boolean } | null;
}

const NO_DRAG: Drag = { order: null, carried: null };

/** The tiles that may change places with `id`: its neighbours up to the next fixed one. */
function range(items: readonly DockItem[], id: string): readonly [number, number] {
  const at = items.findIndex((item) => item.id === id);
  let first = at;
  let last = at;
  while (items[first - 1]?.movable) first -= 1;
  while (items[last + 1]?.movable) last += 1;
  return [first, last];
}

/** How far a pointer went away from the edge of the screen; less than nothing when it did. */
const across = (side: DockSide, dx: number, dy: number): number =>
  side === 'bottom' ? dy : side === 'right' ? dx : -dx;

export interface DockPointerOptions {
  readonly side: DockSide;
  readonly items: readonly DockItem[];
  readonly slots: readonly DockSlot[];
  readonly gap: number;
  readonly paddingX: number;
  readonly tile: number;
  readonly motion: DockMotion;
  readonly onReorder?: (ids: readonly string[]) => void;
  readonly onRemove?: (id: string) => void;
}

/** What the pointer does to a dock: the tile under it, and a tile carried along or out. */
export function useDockPointer(options: DockPointerOptions) {
  const { side, items, slots, gap, paddingX, tile, motion, onReorder, onRemove } = options;

  const [drag, setDrag] = React.useState<Drag>(NO_DRAG);
  // The end of a drag can come before the render of its last step.
  const latest = React.useRef<Drag>(NO_DRAG);
  const change = (next: Drag): void => {
    latest.current = next;
    setDrag(next);
  };
  const [pressed, setPressed] = React.useState<string | null>(null);
  const press = React.useRef<Press | null>(null);
  const rowLeft = React.useRef<number | null>(null);
  const { swallow, swallowed } = useSwallow(() => press.current?.dragging === true);

  // Invalidate cached row origin whenever layout geometry changes.
  React.useLayoutEffect(() => {
    rowLeft.current = null;
  }, [slots, paddingX, gap]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const reset = (): void => {
      rowLeft.current = null;
    };
    window.addEventListener('resize', reset, { passive: true });
    return () => window.removeEventListener('resize', reset);
  }, []);

  const alongOf = (event: HostSurfacePointerEvent): number => {
    rowLeft.current ??= side === 'bottom' ? event.rect.left : event.rect.top;
    return (side === 'bottom' ? event.clientX : event.clientY) - rowLeft.current - paddingX;
  };

  const under = (x: number, { places } = motion.places()): string | null => {
    const index = places.findIndex((place, at) => {
      const width = slots[at]?.width ?? 0;
      return Math.abs(x - place.x) <= (width * place.scale + gap) / 2;
    });
    const slot = slots[index];
    return slot && !slot.fixed ? slot.id : null;
  };

  const settle = (dropped: boolean): void => {
    const held = press.current;
    press.current = null;
    setPressed(null);
    rowLeft.current = null;
    if (!held?.dragging) return;
    swallow();
    const { carried, order } = latest.current;
    if (dropped && carried?.out) onRemove?.(held.id);
    else if (dropped && order) onReorder?.(order);
    motion.release();
    change(NO_DRAG);
  };

  const move = (event: HostSurfacePointerEvent): void => {
    const x = alongOf(event);
    const held = press.current;
    if (!held || held.pointerId !== event.pointerId) {
      if (event.pointerType === 'touch') return;
      motion.hover(under(x, motion.point(x)));
      return;
    }
    const away = Math.hypot(event.clientX - held.x, event.clientY - held.y);
    const item = items.find(({ id }) => id === held.id);
    if (!held.dragging) {
      if (away < SLACK || !item?.movable || !(onReorder ?? onRemove)) return;
      held.dragging = true;
      event.setPointerCapture();
      motion.hover(null);
    }
    const lift = across(side, event.clientX - held.x, event.clientY - held.y);
    const out = onRemove !== undefined && lift < -tile * 1.5;
    motion.hold(held.id, x, lift);
    const known = latest.current;
    let { order } = known;
    if (onReorder) {
      const [first, last] = range(items, held.id);
      const index = Math.max(first, Math.min(last, dropIndex(slots, held.id, x, gap)));
      const ids = order ?? items.map(({ id }) => id);
      if (ids.indexOf(held.id) !== index) order = movedTo(ids, held.id, index);
    }
    if (known.carried?.out !== out || known.order !== order)
      change({ order, carried: { id: held.id, out } });
  };

  const down = (event: HostSurfacePointerEvent): void => {
    if (event.button !== 0) return;
    rowLeft.current = null;
    const id = under(alongOf(event));
    if (id === null) return;
    const { pointerId, clientX, clientY } = event;
    setPressed(id);
    press.current = { pointerId, id, x: clientX, y: clientY, dragging: false };
  };

  const leave = (): void => {
    if (press.current?.dragging) return;
    press.current = null;
    rowLeft.current = null;
    setPressed(null);
    motion.rest();
    motion.hover(null);
  };

  const handlers = usePointerHandlers({
    down,
    move,
    up: () => settle(true),
    cancel: () => settle(false),
    leave,
  });

  return {
    under,
    pressed,
    order: drag.order,
    carried: drag.carried,
    /** True for the press that ends a drag. */
    swallowed,
    handlers,
  };
}

export interface SeparatorResizeOptions {
  readonly side: DockSide;
  readonly tile: number;
  readonly tileRange: readonly [number, number];
  readonly motion: DockMotion;
  readonly pointerInsideRef: React.RefObject<boolean>;
  readonly onTileResize?: (tile: number) => void;
}

/** Handles pointer dragging away from the edge on a Dock separator to resize tile size in real time. */
export function useSeparatorResize({
  side,
  tile,
  tileRange,
  motion,
  pointerInsideRef,
  onTileResize,
}: SeparatorResizeOptions) {
  const [resizing, setResizing] = React.useState(false);
  const dragRef = React.useRef<{
    readonly pointerId: number;
    readonly startX: number;
    readonly startY: number;
    readonly startTile: number;
    lastTile: number;
  } | null>(null);
  const end = React.useCallback(
    (event?: HostSurfacePointerEvent) => {
      const drag = dragRef.current;
      if (!drag || (event && drag.pointerId !== event.pointerId)) return;
      event?.releasePointerCapture();
      dragRef.current = null;
      setResizing(false);
      motion.lock(false, pointerInsideRef.current);
    },
    [motion, pointerInsideRef],
  );
  React.useEffect(
    () => () => {
      if (dragRef.current !== null) {
        dragRef.current = null;
        motion.lock(false, false);
      }
    },
    [motion],
  );
  const onPointerDownEvent = React.useCallback(
    (event: HostSurfacePointerEvent) => {
      if (!onTileResize || event.button !== 0) return;
      event.preventDefault?.();
      event.stopPropagation?.();
      event.setPointerCapture();
      motion.rest();
      motion.lock(true);
      setResizing(true);
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startTile: tile,
        lastTile: tile,
      };
    },
    [motion, onTileResize, tile],
  );
  const onPointerMoveEvent = React.useCallback(
    (event: HostSurfacePointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId || !onTileResize) return;
      event.stopPropagation?.();
      const [minTile, maxTile] = tileRange;
      const away = -across(side, event.clientX - drag.startX, event.clientY - drag.startY);
      const deltaTile = away * (DOCK.tile / DOCK.height);
      const nextTile = Math.max(minTile, Math.min(maxTile, Math.round(drag.startTile + deltaTile)));
      if (nextTile !== drag.lastTile) {
        drag.lastTile = nextTile;
        onTileResize(nextTile);
      }
    },
    [side, onTileResize, tileRange],
  );
  const onPointerCancel = React.useCallback(() => end(), [end]);
  const handlers = React.useMemo(
    () =>
      onTileResize
        ? { onPointerDownEvent, onPointerMoveEvent, onPointerUpEvent: end, onPointerCancel }
        : undefined,
    [onTileResize, onPointerDownEvent, onPointerMoveEvent, end, onPointerCancel],
  );
  return { resizing, handlers };
}

/** The order after Alt and an arrow, or `null` at the end of the way. */
export function nudged(
  items: readonly DockItem[],
  id: string,
  step: -1 | 1,
): readonly string[] | null {
  const at = items.findIndex((item) => item.id === id);
  if (!items[at]?.movable || !items[at + step]?.movable) return null;
  return movedTo(
    items.map((item) => item.id),
    id,
    at + step,
  );
}

/** The tile the arrow, Home or End goes to; `undefined` for any other key. */
export function stepTile(
  ids: readonly string[],
  id: string,
  { key }: Pick<HostKeyEvent, 'key'>,
  side: DockSide = 'bottom',
): string | undefined {
  const at = ids.indexOf(id);
  if (key === DOCK_KEYS[side].after) return ids[(at + 1) % ids.length];
  if (key === DOCK_KEYS[side].before) return ids[(at - 1 + ids.length) % ids.length];
  if (key === 'Home') return ids[0];
  if (key === 'End') return ids.at(-1);
  return undefined;
}
