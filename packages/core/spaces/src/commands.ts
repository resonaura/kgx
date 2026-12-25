/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { enterFull, enterSplit, leaveFull, swapSplit } from './full.js';
import {
  arrangeWindows,
  floatWindow,
  isArrangement,
  resizeWindow,
  snapWindow,
  unsnapWindow,
  zoomWindow,
} from './snap.js';
import { moveToSpace, setTiled, stepSpace } from './spaces.js';
import {
  arrange,
  rowOf,
  screenOf,
  slotsOf,
  spaceById,
  spaceOn,
  spacesOf,
  updateSpace,
  windowsOn,
} from './state.js';
import { besideOf, swapTiles } from './tiles.js';
import type { DesktopState, FillZone } from './types.js';
import {
  cycleWindow,
  focusWindow,
  hideApp,
  hideOthers,
  isTiled,
  minimizeWindow,
} from './windows.js';

const FILLS: readonly string[] = [
  'fill',
  'left',
  'right',
  'top',
  'bottom',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
] satisfies readonly FillZone[];
const isFill = (name: string): name is FillZone => FILLS.includes(name);

const SIDES = { left: 'w', right: 'e', up: 'n', down: 's' } as const;
const GROW = 40;

/** A window beside the one with the keyboard, whatever its kind of arrangement. */
function beside(state: DesktopState, id: number, side: keyof typeof SIDES): number | null {
  const window = state.windows[id];
  if (!window) return null;
  const on = windowsOn(state, screenOf(state, window).id);
  return besideOf(new Map(on.map((other) => [other.id, other.rect])), id, SIDES[side]);
}

const isSide = (name: string | undefined): name is keyof typeof SIDES =>
  name !== undefined && Object.hasOwn(SIDES, name);

/**
 * What keys and menus do to the window with the keyboard and to the desktop in view. A name that
 * is none, or a command that has nothing to act on, leaves the state as it is.
 */
export function runCommand(state: DesktopState, command: string): DesktopState {
  switch (command) {
    case 'space-left':
      return stepSpace(state, state.screen, -1);
    case 'space-right':
      return stepSpace(state, state.screen, 1);
    case 'show-desktop':
      return { ...state, bare: !state.bare };
    case 'next-window':
      return cycleWindow(state, 1);
    case 'previous-window':
      return cycleWindow(state, -1);
    case 'hide':
      return state.apps[0] === undefined ? state : hideApp(state, state.apps[0]);
    case 'hide-others':
      return hideOthers(state);
    case 'tile': {
      const space = spaceOn(state, state.screen);
      return space ? setTiled(state, space.id, !space.tiled) : state;
    }
  }
  const id = state.focused;
  const window = id === null ? undefined : state.windows[id];
  if (id === null || !window) return state;
  if (isFill(command)) return snapWindow(state, id, command);
  if (isArrangement(command)) return arrangeWindows(state, id, command);
  const space = spaceById(state, window.space);
  switch (command) {
    case 'center':
      return snapWindow(state, id, 'center');
    case 'zoom':
      return zoomWindow(state, id);
    case 'back':
      return unsnapWindow(state, id);
    case 'minimize':
      return minimizeWindow(state, id);
    case 'full-screen':
      return space?.kind === 'full' ? focusWindow(leaveFull(state, id), id) : enterFull(state, id);
    case 'split-left':
    case 'split-right': {
      const other = windowsOn(state, screenOf(state, window).id, window.space).findLast(
        (entry) => entry.id !== id && entry.resizable,
      );
      const side = command === 'split-left' ? 'left' : 'right';
      return other ? enterSplit(state, id, other.id, side) : state;
    }
    case 'swap-split':
      return space ? swapSplit(state, space.id) : state;
    case 'float':
      return floatWindow(state, id, !window.floating);
    case 'window-space-left':
    case 'window-space-right': {
      const row = spacesOf(state, rowOf(state, screenOf(state, window).id)).filter(
        ({ kind }) => kind === 'desktop',
      );
      const by = command === 'window-space-left' ? -1 : 1;
      const at = row.findIndex((entry) => entry.id === window.space);
      const next = at < 0 ? undefined : row[at + by];
      return next ? focusWindow(moveToSpace(state, id, next.id), id) : state;
    }
  }
  const [verb, side] = command.split(':');
  if (!isSide(side)) return state;
  if (verb === 'focus') {
    const other = beside(state, id, side);
    return other === null ? state : focusWindow(state, other);
  }
  if (verb === 'move' && space && isTiled(state, id)) {
    const screen = screenOf(state, window);
    const other = besideOf(slotsOf(state, space, screen), id, SIDES[side]);
    const tile = space.tiles[screen.id];
    if (other === null || !tile) return state;
    const tiles = { ...space.tiles, [screen.id]: swapTiles(tile, id, other) };
    return arrange(updateSpace(state, space.id, { tiles }));
  }
  if (verb === 'resize') {
    const grows = side === 'right' || side === 'down';
    const lying = side === 'left' || side === 'right';
    const by = grows ? GROW : -GROW;
    const [dx, dy] = lying ? [by, 0] : [0, by];
    const next = resizeWindow(state, id, lying ? 'e' : 's', dx, dy, { plain: true });
    // The last window of a row has its other side to move.
    return next.windows[id]?.rect === window.rect
      ? resizeWindow(state, id, lying ? 'w' : 'n', -dx, -dy, { plain: true })
      : next;
  }
  return state;
}
