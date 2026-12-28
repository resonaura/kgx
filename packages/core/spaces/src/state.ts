/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { areaOf, fitSlot, inset, onPixels, overlap, sameRect, zoneRect } from './geometry.js';
import { tileRects, tileSlots } from './tiles.js';
import {
  EVERYWHERE,
  ROW,
  type DesktopSettings,
  type DesktopState,
  type FillZone,
  type Limits,
  type ModelWindow,
  type Rect,
  type Screen,
  type Space,
  type Zone,
} from './types.js';

export const SETTINGS: DesktopSettings = {
  separate: true,
  gap: 8,
  edges: true,
  follow: true,
  magnetic: true,
  bar: true,
  held: true,
};

export const isFilled = (zone: Zone | null): zone is FillZone =>
  zone !== null && zone !== 'center' && zone !== 'part';

export const LIMITS: Limits = { minWidth: 240, minHeight: 140 };

/** What is between the two windows of a split view, for the divider. */
export const SPLIT_GAP = 8;

export function createDesktop(
  screens: readonly Screen[],
  settings: Partial<DesktopSettings> = {},
): DesktopState {
  const [first] = screens;
  if (!first) throw new RangeError('A desktop needs a screen.');
  const all = { ...SETTINGS, ...settings };
  let state: DesktopState = {
    screens,
    spaces: [],
    current: {},
    windows: {},
    order: [],
    focused: null,
    apps: [],
    hidden: [],
    screen: first.id,
    assigned: {},
    bare: false,
    settings: all,
    saved: [],
    nextSpace: 1,
  };
  for (const row of all.separate ? screens.map(({ id }) => id) : [ROW]) {
    const [next, id] = newSpace(state, { row });
    state = { ...next, current: { ...next.current, [row]: id } };
  }
  return state;
}

/** Adds a space behind the last one, or behind `after`. */
export function newSpace(
  state: DesktopState,
  space: Pick<Space, 'row'> & Partial<Space>,
  after?: string,
): readonly [DesktopState, string] {
  const id = `space-${state.nextSpace}`;
  const made: Space = { kind: 'desktop', tiled: false, tiles: {}, ...space, id };
  const at = state.spaces.findIndex((other) => other.id === after);
  const spaces =
    at < 0
      ? [...state.spaces, made]
      : [...state.spaces.slice(0, at + 1), made, ...state.spaces.slice(at + 1)];
  return [{ ...state, spaces, nextSpace: state.nextSpace + 1 }, id];
}

export const screenById = (state: DesktopState, id: string): Screen | undefined =>
  state.screens.find((screen) => screen.id === id);

/** The first screen; a desktop always has one. */
export function mainScreen(state: DesktopState): Screen {
  const [first] = state.screens;
  if (!first) throw new RangeError('A desktop needs a screen.');
  return first;
}

export const rowOf = (state: DesktopState, screen: string): string =>
  state.settings.separate ? screen : ROW;

export const spaceById = (state: DesktopState, id: string | undefined): Space | undefined =>
  state.spaces.find((space) => space.id === id);

export const spacesOf = (state: DesktopState, row: string): readonly Space[] =>
  state.spaces.filter((space) => space.row === row);

/** The space in view on a screen. */
export const spaceOn = (state: DesktopState, screen: string): Space | undefined =>
  spaceById(state, state.current[rowOf(state, screen)]);

/** The screen a rectangle is on for the most part. */
export function screenAt(state: DesktopState, rect: Rect): Screen {
  let best = mainScreen(state);
  let most = 0;
  for (const screen of state.screens) {
    const shared = overlap(screen.frame, rect);
    if (shared > most) [best, most] = [screen, shared];
  }
  return best;
}

export function screenOf(state: DesktopState, window: ModelWindow): Screen {
  const space = spaceById(state, window.space);
  if (space) {
    const own = screenById(state, space.row);
    if (own) return own;
    const tiled = Object.entries(space.tiles).find(([, tile]) =>
      tileSlots(tile, UNIT, 0, () => undefined).has(window.id),
    );
    const screen = tiled && screenById(state, tiled[0]);
    if (screen) return screen;
  }
  return screenAt(state, window.rect);
}

const UNIT: Rect = { x: 0, y: 0, width: 1, height: 1 };

export function windowsOf(state: DesktopState, space: string): readonly ModelWindow[] {
  return state.order.flatMap((id) => {
    const window = state.windows[id];
    return window?.space === space ? [window] : [];
  });
}

export const isShown = (state: DesktopState, window: ModelWindow): boolean =>
  !window.minimized && !state.hidden.includes(window.app);

/** The windows of a space on a screen, from the back to the front, with those on all desktops. */
export function windowsOn(
  state: DesktopState,
  screen: string,
  space = spaceOn(state, screen)?.id,
): readonly ModelWindow[] {
  const kind = spaceById(state, space)?.kind;
  return state.order.flatMap((id) => {
    const window = state.windows[id];
    if (!window || !isShown(state, window)) return [];
    if (window.space !== space && !(window.space === EVERYWHERE && kind === 'desktop')) return [];
    return screenOf(state, window).id === screen ? [window] : [];
  });
}

/** The person can see it now. */
export function inView(state: DesktopState, window: ModelWindow): boolean {
  if (!isShown(state, window)) return false;
  return window.space === EVERYWHERE || Object.values(state.current).includes(window.space);
}

export function update(
  state: DesktopState,
  id: number,
  change: Partial<Omit<ModelWindow, 'id'>>,
): DesktopState {
  const window = state.windows[id];
  if (!window) return state;
  return { ...state, windows: { ...state.windows, [id]: { ...window, ...change } } };
}

export const updateSpace = (
  state: DesktopState,
  id: string,
  change: Partial<Omit<Space, 'id'>>,
): DesktopState => ({
  ...state,
  spaces: state.spaces.map((space) => (space.id === id ? { ...space, ...change } : space)),
});

export const limitsOf =
  (state: DesktopState) =>
  (id: number): Limits | undefined =>
    state.windows[id]?.limits;

/** The room for tiles on a screen: all of it in full screen, with a gap around on a desktop. */
export function tileArea(state: DesktopState, space: Space, screen: Screen): Rect {
  if (space.kind === 'full') return screen.frame;
  return state.settings.gap > 0 ? inset(areaOf(screen), state.settings.gap) : areaOf(screen);
}

export const tileGap = (state: DesktopState, space: Space): number =>
  space.kind === 'full' ? SPLIT_GAP : state.settings.gap;

/** The slots of the tiles of a space on a screen. */
export function slotsOf(
  state: DesktopState,
  space: Space,
  screen: Screen,
): ReadonlyMap<number, Rect> {
  return tileSlots(
    space.tiles[screen.id],
    tileArea(state, space, screen),
    tileGap(state, space),
    limitsOf(state),
  );
}

/** Works out again where the windows are that do not have a place of their own. */
export function arrange(state: DesktopState): DesktopState {
  const windows: Record<number, ModelWindow> = { ...state.windows };
  let changed = false;
  const put = (window: ModelWindow, rect: Rect, screen: Screen): void => {
    const exact = onPixels(rect, screen.scale);
    if (sameRect(exact, window.rect)) return;
    windows[window.id] = { ...window, rect: exact };
    changed = true;
  };
  const tiled = new Set<number>();
  for (const space of state.spaces) {
    for (const [on, tile] of Object.entries(space.tiles)) {
      const screen = screenById(state, on);
      if (!screen) continue;
      const area = tileArea(state, space, screen);
      for (const [id, rect] of tileRects(tile, area, tileGap(state, space), limitsOf(state))) {
        const window = state.windows[id];
        if (!window) continue;
        tiled.add(id);
        put(window, rect, screen);
      }
    }
  }
  for (const window of Object.values(state.windows)) {
    if (!isFilled(window.zone) || tiled.has(window.id)) continue;
    const screen = screenOf(state, window);
    const area = areaOf(screen);
    const zone = zoneRect(window.zone, area, state.settings.gap);
    put(window, fitSlot(zone, window.limits, area), screen);
  }
  return changed ? { ...state, windows } : state;
}
