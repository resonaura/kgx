/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { areaOf, carryRect } from './geometry.js';
import { leaveFull } from './full.js';
import {
  arrange,
  newSpace,
  rowOf,
  screenById,
  screenOf,
  spaceById,
  spacesOf,
  update,
  updateSpace,
  windowsOf,
} from './state.js';
import { tileWindows } from './tiles.js';
import { EVERYWHERE, type DesktopState, type Space } from './types.js';
import { focusWindow, settleFocus, tileWindow, untileWindow } from './windows.js';

/** As many as a row of desktops takes. */
export const MOST_SPACES = 16;

/** Adds an empty desktop at the end of a row. It does not go there. */
export function addSpace(
  state: DesktopState,
  row: string,
  space: Partial<Space> = {},
): DesktopState {
  if (spacesOf(state, row).length >= MOST_SPACES) return state;
  return newSpace(state, { ...space, row })[0];
}

/** Removes a desktop. Its windows go to the one beside it; the last desktop stays. */
export function removeSpace(state: DesktopState, id: string): DesktopState {
  const space = spaceById(state, id);
  if (!space) return state;
  if (space.kind === 'full') {
    return windowsOf(state, id).reduce((next, window) => leaveFull(next, window.id), state);
  }
  const row = spacesOf(state, space.row);
  const at = row.indexOf(space);
  const other =
    row.slice(0, at).findLast(({ kind }) => kind === 'desktop') ??
    row.slice(at).find((entry) => entry !== space && entry.kind === 'desktop');
  if (!other) return state;
  let next = windowsOf(state, id).reduce(
    (moved, window) => moveToSpace(moved, window.id, other.id),
    state,
  );
  const windows = Object.fromEntries(
    Object.values(next.windows).map((window) => [
      window.id,
      window.home === id ? { ...window, home: other.id } : window,
    ]),
  );
  next = {
    ...next,
    windows,
    spaces: next.spaces.filter((entry) => entry.id !== id),
    assigned: Object.fromEntries(Object.entries(next.assigned).filter(([, to]) => to !== id)),
  };
  return next.current[space.row] === id ? switchSpace(next, other.id) : next;
}

export const renameSpace = (state: DesktopState, id: string, name: string): DesktopState =>
  updateSpace(state, id, { name: name.trim() === '' ? undefined : name.trim() });

/** Puts a space at another place of its row. */
export function moveSpace(state: DesktopState, id: string, index: number): DesktopState {
  const space = spaceById(state, id);
  if (!space) return state;
  const rest = spacesOf(state, space.row).filter((other) => other !== space);
  const row = [...rest.slice(0, index), space, ...rest.slice(index)];
  return { ...state, spaces: [...state.spaces.filter((other) => other.row !== space.row), ...row] };
}

/** Desktops count on over all screens; full screen has the name of its program. */
export function spaceTitle(
  state: DesktopState,
  id: string,
  nameOf: (app: string) => string = (app) => app,
): string {
  const space = spaceById(state, id);
  if (!space) return '';
  if (space.name !== undefined) return space.name;
  if (space.kind === 'full') {
    return Object.values(space.tiles)
      .flatMap((tile) => tileWindows(tile))
      .flatMap((window) => state.windows[window]?.app ?? [])
      .map(nameOf)
      .join(' & ');
  }
  const desktops = state.spaces.filter(({ kind }) => kind === 'desktop');
  return `Desktop ${desktops.indexOf(space) + 1}`;
}

/** Shows a space and gives the keyboard to what was last in front there. */
export function switchSpace(state: DesktopState, id: string): DesktopState {
  const space = spaceById(state, id);
  if (!space) return state;
  const screen = screenById(state, space.row)?.id ?? state.screen;
  const next = {
    ...state,
    current: { ...state.current, [space.row]: id },
    screen,
    bare: false,
  };
  const front = windowsOf(next, id).findLast(
    ({ minimized, app }) => !minimized && !next.hidden.includes(app),
  );
  if (front) return focusWindow(next, front.id);
  const [app] = next.apps;
  return app === undefined ? { ...next, focused: null } : settleFocus(next, app);
}

/** The space beside the one in view, without going around the end. */
export function stepSpace(state: DesktopState, screen: string, by: 1 | -1): DesktopState {
  const row = rowOf(state, screen);
  const spaces = spacesOf(state, row);
  const next = spaces[spaces.findIndex(({ id }) => id === state.current[row]) + by];
  return next ? switchSpace(state, next.id) : state;
}

/** Moves a window with its dialogs to another desktop, or to all of them. */
export function moveToSpace(state: DesktopState, id: number, to: string): DesktopState {
  const window = state.windows[id];
  if (!window || window.space === to) return state;
  if (spaceById(state, window.space)?.kind === 'full') {
    return moveToSpace(leaveFull(state, id), id, to);
  }
  if (to === EVERYWHERE) {
    return arrange(update(untileWindow(state, id), id, { space: EVERYWHERE, zone: null }));
  }
  const space = spaceById(state, to);
  if (space?.kind !== 'desktop') return state;
  const from = screenOf(state, window);
  let next = update(untileWindow(state, id), id, { space: to });
  const screen = screenById(next, space.row);
  if (screen && screen.id !== from.id) {
    const carry = (rect: typeof window.rect) =>
      carryRect(rect, areaOf(from), areaOf(screen), window.limits);
    next = update(next, id, { rect: carry(window.rect), free: carry(window.free) });
  }
  next = arrange(tileWindow(next, id, null));
  for (const child of Object.values(state.windows)) {
    if (child.parent === id) next = moveToSpace(next, child.id, to);
  }
  return state.focused === id && !Object.values(next.current).includes(to)
    ? settleFocus(next, window.app)
    : next;
}

/** Says where the windows of a program open: a desktop, all of them, or wherever the person is. */
export function assignApp(state: DesktopState, app: string, to: string | null): DesktopState {
  const { [app]: _before, ...rest } = state.assigned;
  const assigned = to === null ? rest : { ...rest, [app]: to };
  const windows = Object.values(state.windows).filter((window) => window.app === app);
  let next: DesktopState = { ...state, assigned };
  for (const { id, space } of windows) {
    if (to !== null) next = moveToSpace(next, id, to);
    else if (space === EVERYWHERE) {
      const here = state.current[rowOf(state, state.screen)];
      if (here !== undefined) next = moveToSpace(next, id, here);
    }
  }
  return next;
}

/** Windows of a tiled desktop arrange themselves; free again, each goes back to its own place. */
export function setTiled(state: DesktopState, id: string, on: boolean): DesktopState {
  const space = spaceById(state, id);
  if (!space || space.kind !== 'desktop' || space.tiled === on) return state;
  if (on) {
    let next = updateSpace(state, id, { tiled: true });
    let last: number | null = null;
    // The largest slots go to the windows in front.
    for (const window of windowsOf(state, id).toReversed()) {
      next = tileWindow(next, window.id, last);
      last = window.id;
    }
    return next;
  }
  const tiled = new Set(Object.values(space.tiles).flatMap((tile) => tileWindows(tile)));
  let next = updateSpace(state, id, { tiled: false, tiles: {} });
  for (const window of tiled) {
    const free = state.windows[window]?.free;
    if (free) next = update(next, window, { rect: free, zone: null });
  }
  return next;
}
