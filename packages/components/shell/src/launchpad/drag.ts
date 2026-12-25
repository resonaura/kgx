/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMotionLayerHandle, HostSurfacePointerEvent } from '@kgx/host';
import { localPoint, usePointerHandlers, useSwallow } from '../pointer.js';
import { cellAt, pageAfter, type LaunchpadGrid } from './grid.js';
import { cellId, findCell, isFolder, joinCells, moveCell, type LaunchpadPages } from './layout.js';

const SLACK = 6;
/** How long an icon rests between two others before they make room. */
const MAKE_ROOM_MS = 140;
/** How long it rests at the side of the screen before the page turns. */
const TURN_MS = 550;
const EDGE = 44;
const HOLD_MS = 600;

interface Press {
  readonly pointerId: number;
  readonly id: string | null;
  readonly x: number;
  readonly y: number;
  readonly page: number;
  mode: 'pressed' | 'swipe' | 'carry';
  last: { x: number; at: number };
  speed: number;
  /** It was held so long that letting go is no press. */
  held?: boolean;
}

interface Carry {
  readonly id: string | null;
  readonly pages: LaunchpadPages | null;
  /** The cell it would go into. */
  readonly target: string | null;
}

const NOTHING: Carry = { id: null, pages: null, target: null };

export interface LaunchpadDragOptions {
  readonly grid: LaunchpadGrid;
  readonly width: number;
  readonly pages: LaunchpadPages;
  readonly page: number;
  /** Search results have no order to change. */
  readonly movable: boolean;
  /** The name of a folder that two programs make. */
  readonly folderName: (apps: readonly [string, string]) => string;
  readonly strip: {
    readonly pull: (from: number, moved: number) => void;
    readonly settle: (to: number) => void;
  };
  readonly onPage: (page: number) => void;
  readonly onPages: (pages: LaunchpadPages) => void;
  /** An icon was held for a while and not carried away. */
  readonly onHold?: () => void;
}

/** Icons carried from place to place, onto each other and to other pages, and pages swiped. */
export function useLaunchpadDrag(options: LaunchpadDragOptions) {
  const { grid, width, pages, page, movable, folderName, strip, onPage, onPages, onHold } = options;
  const perPage = grid.columns * grid.rows;
  const layer = React.useRef<HostMotionLayerHandle | null>(null);
  const press = React.useRef<Press | null>(null);
  const [carry, setCarry] = React.useState<Carry>(NOTHING);
  const latest = React.useRef<Carry>(NOTHING);
  const wait = React.useRef<{
    key: string;
    timer: ReturnType<typeof setTimeout>;
    act: () => void;
  } | null>(null);
  const { swallow, swallowed } = useSwallow(() => {
    const now = press.current;
    return now !== null && (now.mode !== 'pressed' || now.held === true);
  });
  const place = React.useRef({ x: 0, y: 0 });

  const change = (next: Carry): void => {
    latest.current = next;
    setCarry(next);
  };
  const forget = (): void => {
    if (wait.current) clearTimeout(wait.current.timer);
    wait.current = null;
  };
  const later = (key: string, ms: number, act: () => void): void => {
    if (wait.current?.key === key) return;
    forget();
    const timer = setTimeout(() => {
      wait.current = null;
      act();
    }, ms);
    wait.current = { key, timer, act };
  };
  React.useEffect(() => forget, []);

  const paint = (): void => {
    const { x, y } = place.current;
    layer.current?.set({ x: x - grid.icon / 2, y: y - grid.icon / 2, scale: 1.08 });
  };
  // The icon in the hand is there only after this render.
  React.useLayoutEffect(paint);

  const over = (x: number, y: number): void => {
    const { id, pages: preview, target } = latest.current;
    if (id === null) return;
    place.current = { x, y };
    paint();
    const side = x < EDGE ? -1 : x > width - EDGE ? 1 : 0;
    const now = preview ?? pages;
    // Past the last page there is a new one, unless it would only trade one lonely icon for another.
    const room = now[page]?.length === 1 && findCell(now, id)?.page === page ? 0 : 1;
    const turned = page + side;
    if (side !== 0 && turned >= 0 && turned < now.length + room) {
      if (target !== null) change({ id, pages: preview, target: null });
      later(`turn:${turned}`, TURN_MS, () => {
        // It comes along to the end of that page, and stays there if it is let go at once.
        const index = Math.min(now[turned]?.length ?? 0, perPage - 1);
        const next = moveCell(now, id, { page: turned, index }, perPage);
        change({ id, pages: next, target: null });
        onPage(findCell(next, id)?.page ?? turned);
      });
      return;
    }
    const hit = cellAt(grid, x, y);
    const cell = hit ? now[page]?.[hit.index] : undefined;
    const under = cell === undefined ? null : cellId(cell);
    if (!hit || under === id) {
      forget();
      if (target !== null) change({ id, pages: preview, target: null });
      return;
    }
    const from = findCell(now, id);
    const carried = from ? now[from.page]?.[from.index] : undefined;
    if (hit.onto && under !== null && !isFolder(carried)) {
      forget();
      if (target !== under) change({ id, pages: preview, target: under });
      return;
    }
    if (target !== null) change({ id, pages: preview, target: null });
    const own = from?.page === page ? 1 : 0;
    const index = Math.min(hit.index, (now[page]?.length ?? 0) - own);
    if (from?.page === page && from.index === index) return forget();
    later(`move:${page}:${index}`, MAKE_ROOM_MS, () =>
      change({ id, pages: moveCell(now, id, { page, index }, perPage), target: null }),
    );
  };

  const end = (dropped: boolean): void => {
    const held = press.current;
    press.current = null;
    if (held?.held) swallow();
    if (!held || held.mode === 'pressed') return forget();
    swallow();
    if (held.mode === 'swipe') {
      const moved = held.last.x - held.x;
      const to = dropped ? pageAfter(page, pages.length, moved, width, held.speed) : page;
      strip.settle(to);
      if (to !== page) onPage(to);
      return;
    }
    // Let go before the others made room: it goes there all the same.
    if (dropped && wait.current?.key.startsWith('move:')) wait.current.act();
    forget();
    const { id, pages: preview, target } = latest.current;
    if (dropped && id !== null) {
      if (target !== null) {
        const folderId = `folder:${Date.now().toString(36)}`;
        const name = folderName([target, id]);
        onPages(joinCells(preview ?? pages, id, target, { folderId, name, perPage }));
      } else if (preview) onPages(preview);
    }
    change(NOTHING);
  };

  const handlers = usePointerHandlers({
    down: (event) => {
      if (event.button !== 0) return;
      const { x, y } = localPoint(event);
      const hit = cellAt(grid, x, y);
      const cell = hit ? pages[page]?.[hit.index] : undefined;
      const corner =
        hit && Math.abs(x - grid.left - ((hit.index % grid.columns) + 0.5) * grid.cellWidth);
      const on = cell !== undefined && corner !== null && corner < grid.icon / 2 + 8;
      const id = on ? cellId(cell) : null;
      const last = { x, at: performance.now() };
      press.current = {
        pointerId: event.pointerId,
        id,
        x,
        y,
        page,
        mode: 'pressed',
        last,
        speed: 0,
      };
      if (id !== null && onHold)
        later('hold', HOLD_MS, () => {
          press.current = press.current && { ...press.current, held: true };
          onHold();
        });
    },
    move: (event: HostSurfacePointerEvent) => {
      const held = press.current;
      if (!held || held.pointerId !== event.pointerId) return;
      const { x, y } = localPoint(event);
      if (held.mode === 'pressed') {
        if (Math.hypot(x - held.x, y - held.y) < SLACK) return;
        forget();
        held.mode = held.id !== null && movable ? 'carry' : 'swipe';
        event.setPointerCapture();
        if (held.mode === 'carry') change({ id: held.id, pages: null, target: null });
      }
      if (held.mode === 'carry') return over(x, y);
      const at = performance.now();
      const passed = Math.max(1, at - held.last.at);
      held.speed = held.speed * 0.6 + ((x - held.last.x) / passed) * 1000 * 0.4;
      held.last = { x, at };
      strip.pull(held.page, x - held.x);
    },
    up: () => end(true),
    cancel: () => end(false),
  });

  return { ...carry, layerRef: layer, handlers, swallowed };
}
