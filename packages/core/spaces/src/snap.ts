/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  areaOf,
  contains,
  detach,
  fitSlot,
  inset,
  moveRect,
  onPixels,
  bottom,
  resizeRect,
  right,
  stick,
  stickEdge,
  zoneAt,
  zoneRect,
} from './geometry.js';
import {
  arrange,
  limitsOf,
  screenOf,
  slotsOf,
  spaceById,
  tileArea,
  tileGap,
  update,
  updateSpace,
  windowsOn,
} from './state.js';
import {
  insertBeside,
  removeTile,
  resizeTile,
  swapTiles,
  tileTarget,
  tileWindows,
} from './tiles.js';
import type { DesktopState, Edge, FillZone, ModelWindow, Rect, Screen, Zone } from './types.js';
import { focusWindow, isTiled, tileWindow, untileWindow } from './windows.js';
import { moveToSpace } from './spaces.js';

/** Lets a window fill a part of its screen. A tiled one becomes free for it. */
export function snapWindow(
  state: DesktopState,
  id: number,
  zone: Exclude<Zone, 'part'>,
): DesktopState {
  const window = state.windows[id];
  if (!window || spaceById(state, window.space)?.kind === 'full') return state;
  const area = areaOf(screenOf(state, window));
  const own = window.zone === null && !isTiled(state, id) ? window.rect : window.free;
  let next = untileWindow(state, id);
  if (isTiled(state, id)) next = update(next, id, { floating: true });
  if (zone === 'center') {
    const { width, height } = window.rect;
    const rect = {
      x: Math.round(area.x + (area.width - width) / 2),
      y: Math.round(area.y + (area.height - height) / 2),
      width,
      height,
    };
    return update(next, id, { rect, free: own, zone: 'center' });
  }
  if (!window.resizable) return state;
  return arrange(update(next, id, { free: own, zone }));
}

/** Back to the place it had before. */
export function unsnapWindow(state: DesktopState, id: number): DesktopState {
  const window = state.windows[id];
  if (!window || window.zone === null) return state;
  return update(state, id, { rect: window.free, zone: null });
}

/** The title bar pressed twice, and the green button with its key: full size, or back. */
export function zoomWindow(state: DesktopState, id: number): DesktopState {
  return state.windows[id]?.zone === 'fill'
    ? unsnapWindow(state, id)
    : snapWindow(state, id, 'fill');
}

/** Layouts of several windows: the one in front first, then those behind it. */
export const ARRANGEMENTS = {
  'left-right': ['left', 'right'],
  'right-left': ['right', 'left'],
  'top-bottom': ['top', 'bottom'],
  'bottom-top': ['bottom', 'top'],
  quarters: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
  'left-quarters': ['left', 'top-right', 'bottom-right'],
  'right-quarters': ['right', 'top-left', 'bottom-left'],
  'top-quarters': ['top', 'bottom-left', 'bottom-right'],
  'bottom-quarters': ['bottom', 'top-left', 'top-right'],
} as const satisfies Readonly<Record<string, readonly FillZone[]>>;

export type Arrangement = keyof typeof ARRANGEMENTS;

export const isArrangement = (name: string): name is Arrangement =>
  Object.hasOwn(ARRANGEMENTS, name);

export function arrangeWindows(
  state: DesktopState,
  id: number,
  arrangement: Arrangement,
): DesktopState {
  const window = state.windows[id];
  if (
    !window ||
    !window.resizable ||
    window.parent !== undefined ||
    spaceById(state, window.space)?.kind === 'full'
  )
    return state;
  const others = windowsOn(state, screenOf(state, window).id, window.space)
    .filter((other) => other.id !== id && other.resizable && other.parent === undefined)
    .map((other) => other.id)
    .reverse();
  const zones = ARRANGEMENTS[arrangement];
  return [id, ...others].slice(0, zones.length).reduce((next, other, at) => {
    const zone = zones[at];
    return zone ? snapWindow(next, other, zone) : next;
  }, state);
}

export interface DragOptions {
  /** The person holds the key that offers zones all over the screen. */
  readonly anywhere?: boolean;
  /** Moves without zones and without a stop at other windows. */
  readonly plain?: boolean;
}

export interface Drag {
  readonly state: DesktopState;
  /** What the window will fill when it is let go of now. */
  readonly preview: Rect | null;
  readonly drop: Drop | null;
}

export type Drop =
  | { readonly type: 'zone'; readonly zone: FillZone }
  | { readonly type: 'tile'; readonly window: number; readonly edge: 'n' | 's' | 'e' | 'w' | null };

export interface Point {
  readonly x: number;
  readonly y: number;
}

const screenUnder = (state: DesktopState, { x, y }: Point, or: Screen): Screen =>
  state.screens.find(({ frame }) => contains(frame, x, y)) ?? or;

/** The rectangles of the windows that a moved one can stop at. */
const around = (state: DesktopState, window: ModelWindow, screen: Screen): readonly Rect[] =>
  windowsOn(state, screen.id)
    .filter((other) => other.id !== window.id)
    .map((other) => other.rect);

/**
 * A window in the hand. `state` is that at the start of the drag, so that a drag which comes back
 * leaves nothing behind.
 */
export function dragWindow(
  state: DesktopState,
  id: number,
  from: Point,
  to: Point,
  { anywhere: asked = false, plain = false }: DragOptions = {},
): Drag {
  const anywhere = asked && state.settings.held;
  const window = state.windows[id];
  if (!window || spaceById(state, window.space)?.kind === 'full') {
    return { state, preview: null, drop: null };
  }
  const screen = screenUnder(state, to, screenOf(state, window));
  const area = areaOf(screen);
  const tiled = isTiled(state, id);
  const taken = window.zone !== null && window.zone !== 'center';
  const start = taken ? detach(window.rect, window.free, from.x) : window.rect;
  // On its way to another screen a window is under the pointer rather than inside one of them.
  const moved =
    state.screens.length > 1
      ? { ...start, x: start.x + to.x - from.x, y: Math.max(area.y, start.y + to.y - from.y) }
      : moveRect(start, to.x - from.x, to.y - from.y, area);
  const magnet = state.settings.magnetic && !plain && !anywhere && !tiled;
  const rect = magnet ? stick(moved, around(state, window, screen), area) : moved;
  const next = update(state, id, tiled ? { rect } : { rect, free: rect, zone: null });
  if (plain) return { state: next, preview: null, drop: null };

  if (tiled) {
    const space = spaceById(state, window.space);
    const slots = space ? slotsOf(state, space, screen) : new Map<number, Rect>();
    const target = tileTarget(slots, id, to.x, to.y);
    const slot = target && slots.get(target.window);
    if (!target || !slot) return { state: next, preview: null, drop: null };
    const { edge } = target;
    const preview =
      edge === null
        ? slot
        : zoneRect(({ w: 'left', e: 'right', n: 'top', s: 'bottom' } as const)[edge], slot);
    return { state: next, preview, drop: { type: 'tile', window: target.window, edge } };
  }
  const under = window.resizable ? zoneAt(to.x, to.y, screen, anywhere) : null;
  const { bar, edges } = state.settings;
  const zone = anywhere || (under === 'fill' ? bar : edges) ? under : null;
  if (zone === null) return { state: next, preview: null, drop: null };
  return {
    state: next,
    preview: onPixels(
      fitSlot(zoneRect(zone, area, state.settings.gap), window.limits, area),
      screen.scale,
    ),
    drop: { type: 'zone', zone },
  };
}

/** Lets go of a window. `start` is the state at the beginning of the drag. */
export function dropWindow(start: DesktopState, drag: Drag, id: number, at: Point): DesktopState {
  const window = drag.state.windows[id];
  const before = start.windows[id];
  if (!window || !before) return drag.state;
  const screen = screenUnder(drag.state, at, screenOf(drag.state, before));
  let next = drag.state;
  const space = spaceById(next, window.space);
  if (next.settings.separate && space && space.row !== screen.id) {
    const there = next.current[screen.id];
    if (there !== undefined) {
      // It is where the hand has put it; only its desktop is another one.
      const { rect } = window;
      next = moveToSpace(next, id, there);
      if (!isTiled(next, id) && next.windows[id]?.space === there) {
        next = update(next, id, { rect, free: rect });
      }
    }
  }
  if (drag.drop?.type === 'zone') {
    const free = before.zone === null ? before.rect : before.free;
    next = update(next, id, { rect: free, free, zone: null });
    if (space && space.row !== screen.id && next.settings.separate) {
      next = update(next, id, { rect: window.rect, free: { ...window.rect } });
    }
    // In the shared row the screen of a window is that of its rectangle.
    if (!next.settings.separate) next = update(next, id, { rect: window.rect });
    next = snapWindow(next, id, drag.drop.zone);
    if (!next.settings.separate) next = update(next, id, { free });
    return focusWindow(arrange(next), id);
  }
  if (drag.drop?.type === 'tile' && space) {
    const { window: other, edge } = drag.drop;
    const tile = space.tiles[screen.id];
    if (tile && tileWindows(tile).includes(other)) {
      const rest = removeTile(tile, id);
      const made = edge === null ? swapTiles(tile, id, other) : insertBeside(rest, id, other, edge);
      next = updateSpace(next, space.id, { tiles: { ...space.tiles, [screen.id]: made } });
    }
  }
  return focusWindow(arrange(next), id);
}

const TOUCH = 2;

/** Arranged windows that have their side where this one has the side in the hand. */
function neighbours(state: DesktopState, window: ModelWindow, edge: Edge) {
  const { rect } = window;
  const gap = state.settings.gap + TOUCH;
  return windowsOn(state, screenOf(state, window).id).flatMap((other) => {
    if (other.id === window.id || other.zone === null || other.zone === 'center') return [];
    const at = other.rect;
    const facing: Edge | null =
      edge === 'e' && Math.abs(at.x - right(rect)) <= gap
        ? 'w'
        : edge === 'w' && Math.abs(right(at) - rect.x) <= gap
          ? 'e'
          : edge === 's' && Math.abs(at.y - bottom(rect)) <= gap
            ? 'n'
            : edge === 'n' && Math.abs(bottom(at) - rect.y) <= gap
              ? 's'
              : null;
    return facing === null ? [] : [{ id: other.id, rect: at, limits: other.limits, edge: facing }];
  });
}

/** Resizes a window by a side in the hand; `state` is that at the start of it. */
export function resizeWindow(
  state: DesktopState,
  id: number,
  edge: Edge,
  dx: number,
  dy: number,
  { plain = false }: Pick<DragOptions, 'plain'> = {},
): DesktopState {
  const window = state.windows[id];
  if (!window?.resizable) return state;
  const screen = screenOf(state, window);
  const space = spaceById(state, window.space);
  const tile = space?.tiles[screen.id];
  if (space && tile && tileWindows(tile).includes(id)) {
    const made = resizeTile(
      tile,
      id,
      edge,
      dx,
      dy,
      tileArea(state, space, screen),
      tileGap(state, space),
      limitsOf(state),
    );
    return arrange(updateSpace(state, space.id, { tiles: { ...space.tiles, [screen.id]: made } }));
  }
  const area = areaOf(screen);
  let rect = resizeRect(window.rect, edge, dx, dy, window.limits, area);
  if (window.zone !== null && window.zone !== 'center') {
    // Windows arranged side by side keep their common side.
    let next = state;
    for (const other of neighbours(state, window, edge)) {
      const by = {
        x: edge === 'e' ? right(rect) - right(window.rect) : rect.x - window.rect.x,
        y: edge === 's' ? bottom(rect) - bottom(window.rect) : rect.y - window.rect.y,
      };
      const moved = resizeRect(other.rect, other.edge, by.x, by.y, other.limits, area);
      next = update(next, other.id, { rect: moved, zone: 'part' });
    }
    return update(next, id, { rect, zone: 'part' });
  }
  if (state.settings.magnetic && !plain) {
    const by = stickEdge(rect, edge, around(state, window, screen), area);
    rect = resizeRect(window.rect, edge, dx + by.dx, dy + by.dy, window.limits, area);
  }
  rect = onPixels(rect, screen.scale);
  return update(state, id, { rect, free: rect, zone: null });
}

/** Lets a window float over the tiles of its desktop, or puts it among them. */
export function floatWindow(state: DesktopState, id: number, on: boolean): DesktopState {
  const window = state.windows[id];
  if (!window || window.floating === on) return state;
  if (!on) return tileWindow(update(state, id, { floating: false }), id, null);
  const next = untileWindow(state, id);
  const area = inset(areaOf(screenOf(state, window)), state.settings.gap);
  const own = { ...window.free };
  const rect = contains(area, own.x, own.y) ? own : window.rect;
  return update(next, id, { floating: true, rect, free: rect });
}
