/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  SPLIT_GAP,
  newSpace,
  screenOf,
  spaceById,
  spacesOf,
  arrange,
  update,
  updateSpace,
} from './state.js';
import { isSplit, removeTile, splitTile, swapTiles, tileWindows } from './tiles.js';
import type { DesktopState, Space, Tile } from './types.js';
import { focusWindow, tileWindow, untileWindow } from './windows.js';

const tileOf = (space: Space): readonly [string, Tile] | undefined =>
  Object.entries(space.tiles)[0];

/** Gives a window the whole screen, as a space of its own beside its desktop. */
export function enterFull(state: DesktopState, id: number): DesktopState {
  const window = state.windows[id];
  if (!window || !window.resizable) return state;
  if (spaceById(state, window.space)?.kind === 'full') return state;
  const screen = screenOf(state, window);
  const home = spaceById(state, window.space)?.id ?? state.current[screen.id];
  const row = spaceById(state, home)?.row ?? screen.id;
  const own = window.zone === null && !inTiles(state, id) ? window.rect : window.free;
  const [next, space] = newSpace(
    untileWindow(state, id),
    { row, kind: 'full', tiles: { [screen.id]: { window: id } } },
    home,
  );
  return focusWindow(
    arrange(update(next, id, { space, free: own, zone: null, minimized: false, home })),
    id,
  );
}

const inTiles = (state: DesktopState, id: number): boolean =>
  state.spaces.some(({ tiles }) =>
    Object.values(tiles).some((tile) => tileWindows(tile).includes(id)),
  );

/** Puts two windows side by side over the whole screen; `other` may be in full screen already. */
export function enterSplit(
  state: DesktopState,
  id: number,
  other: number,
  side: 'left' | 'right' = 'left',
): DesktopState {
  if (id === other || !state.windows[other]?.resizable) return state;
  const base = enterFull(state, id);
  const space = spaceById(base, base.windows[id]?.space);
  const found = space && tileOf(space);
  if (space?.kind !== 'full' || !found || isSplit(found[1])) return state;
  // The other one gives up a space of its own, and its window goes over to this one.
  let next = leaveFull(base, other);
  const window = next.windows[other];
  if (!window) return state;
  const own = window.zone === null && !inTiles(next, other) ? window.rect : window.free;
  next = update(untileWindow(next, other), other, {
    space: space.id,
    free: own,
    zone: null,
    minimized: false,
    home: window.space,
  });
  const [mine, its]: readonly [Tile, Tile] = [{ window: id }, { window: other }];
  const tile = side === 'left' ? splitTile('x', mine, its) : splitTile('x', its, mine);
  return focusWindow(arrange(updateSpace(next, space.id, { tiles: { [found[0]]: tile } })), id);
}

/** Moves the divider of a split view; `ratio` is what the window at the left has. */
export function divide(state: DesktopState, id: string, ratio: number): DesktopState {
  const space = spaceById(state, id);
  const found = space && tileOf(space);
  if (space?.kind !== 'full' || !found || !isSplit(found[1])) return state;
  const part = Math.max(0.2, Math.min(0.8, ratio));
  return arrange(updateSpace(state, id, { tiles: { [found[0]]: { ...found[1], ratio: part } } }));
}

/** The two windows of a split view change sides. */
export function swapSplit(state: DesktopState, id: string): DesktopState {
  const space = spaceById(state, id);
  const found = space && tileOf(space);
  if (!space || !found || !isSplit(found[1])) return state;
  const [a, b] = tileWindows(found[1]);
  if (a === undefined || b === undefined) return state;
  return arrange(updateSpace(state, id, { tiles: { [found[0]]: swapTiles(found[1], a, b) } }));
}

/** Where the divider is, in points of the shell. */
export function dividerOf(state: DesktopState, space: Space): { x: number; width: number } | null {
  const found = tileOf(space);
  if (space.kind !== 'full' || !found || !isSplit(found[1])) return null;
  const [first] = tileWindows(found[1].first);
  const rect = first === undefined ? undefined : state.windows[first]?.rect;
  return rect ? { x: rect.x + rect.width, width: SPLIT_GAP } : null;
}

/**
 * Takes a window out of full screen, back to its desktop and place. The other one of a split view
 * stays in full screen by itself. `closing` leaves the window where it is: it is about to go.
 */
export function leaveFull(state: DesktopState, id: number, closing = false): DesktopState {
  const window = state.windows[id];
  const space = window && spaceById(state, window.space);
  const found = space && tileOf(space);
  if (!window || !space || space.kind !== 'full' || !found) return state;
  const row = spacesOf(state, space.row);
  const home =
    row.find((entry) => entry.id === window.home && entry.kind === 'desktop') ??
    row.slice(0, row.indexOf(space)).findLast(({ kind }) => kind === 'desktop') ??
    row.find(({ kind }) => kind === 'desktop');
  if (!home) return state;
  const rest = removeTile(found[1], id);
  let next = rest
    ? updateSpace(state, space.id, { tiles: { [found[0]]: rest } })
    : { ...state, spaces: state.spaces.filter((entry) => entry.id !== space.id) };
  if (next.current[space.row] === space.id && (!rest || !closing)) {
    next = { ...next, current: { ...next.current, [space.row]: home.id } };
  }
  next = update(next, id, { space: home.id, rect: window.free, home: undefined, zone: null });
  return closing ? arrange(next) : arrange(tileWindow(next, id, null));
}
