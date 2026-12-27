/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { usePointerHandlers, useSwallow } from '../pointer.js';
import { dropIndex, movedTo, type DockSlot } from './geometry.js';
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

export interface DockPointerOptions {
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
  const { items, slots, gap, paddingX, tile, motion, onReorder, onRemove } = options;

  const [drag, setDrag] = React.useState<Drag>(NO_DRAG);
  // The end of a drag can come before the render of its last step.
  const latest = React.useRef<Drag>(NO_DRAG);
  const change = (next: Drag): void => {
    latest.current = next;
    setDrag(next);
  };
  const [pressed, setPressed] = React.useState<string | null>(null);
  const press = React.useRef<Press | null>(null);
  const { swallow, swallowed } = useSwallow(() => press.current?.dragging === true);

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
    if (!held?.dragging) return;
    swallow();
    const { carried, order } = latest.current;
    if (dropped && carried?.out) onRemove?.(held.id);
    else if (dropped && order) onReorder?.(order);
    motion.release();
    change(NO_DRAG);
  };

  const move = (event: HostSurfacePointerEvent): void => {
    const x = event.clientX - event.rect.left - paddingX;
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
    const lift = event.clientY - held.y;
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
    const id = under(event.clientX - event.rect.left - paddingX);
    if (id === null) return;
    const { pointerId, clientX, clientY } = event;
    setPressed(id);
    press.current = { pointerId, id, x: clientX, y: clientY, dragging: false };
  };

  const leave = (): void => {
    if (press.current?.dragging) return;
    press.current = null;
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
): string | undefined {
  const at = ids.indexOf(id);
  if (key === 'ArrowRight') return ids[(at + 1) % ids.length];
  if (key === 'ArrowLeft') return ids[(at - 1 + ids.length) % ids.length];
  if (key === 'Home') return ids[0];
  if (key === 'End') return ids.at(-1);
  return undefined;
}
