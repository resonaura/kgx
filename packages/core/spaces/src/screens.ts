/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { areaOf, carryRect, sameRect } from './geometry.js';
import { arrange, mainScreen, newSpace, screenById, screenOf, spacesOf } from './state.js';
import {
  ROW,
  type DesktopState,
  type ModelWindow,
  type Rect,
  type Screen,
  type Space,
} from './types.js';
import { setTiled } from './spaces.js';

const rename = (space: Space, from: string, to: string): Space => {
  const { [from]: tile, ...rest } = space.tiles;
  return tile ? { ...space, tiles: { ...rest, [to]: tile } } : space;
};

/** Moves what is on a screen to another one, and remembers it for its return. */
function leave(state: DesktopState, gone: Screen, to: Screen): DesktopState {
  const windows = Object.fromEntries(
    Object.values(state.windows).map((window): [number, ModelWindow] => {
      if (screenOf(state, window).id !== gone.id) return [window.id, window];
      const carry = (rect: typeof window.rect) =>
        carryRect(rect, areaOf(gone), areaOf(to), window.limits);
      const [rect, free] = [carry(window.rect), carry(window.free)];
      const away = window.away ?? { screen: gone.id, free: window.free, put: free };
      return [window.id, { ...window, rect, free, away: { ...away, put: free } }];
    }),
  );
  const spaces = state.spaces.map((space) =>
    space.row === gone.id
      ? { ...rename(space, gone.id, to.id), row: to.id, origin: space.origin ?? gone.id }
      : space.row === ROW
        ? // A window of the shared row stays among the tiles only where its screen is.
          {
            ...space,
            tiles: Object.fromEntries(Object.entries(space.tiles).filter(([on]) => on !== gone.id)),
          }
        : space,
  );
  const { [gone.id]: _row, ...current } = state.current;
  return { ...state, windows, spaces, current };
}

/** Brings back to a screen what was on it when it went, unless the person has moved it since. */
function enter(state: DesktopState, screen: Screen): DesktopState {
  const main = mainScreen(state);
  const back = state.spaces.filter(({ origin }) => origin === screen.id);
  const ids = new Set(back.map(({ id }) => id));
  const windows = Object.fromEntries(
    Object.values(state.windows).map((window): [number, ModelWindow] => {
      const { away, ...rest } = window;
      if (away?.screen !== screen.id) return [window.id, window];
      const untouched = sameRect(away.put, window.free);
      if (ids.has(window.space) || (untouched && !state.settings.separate)) {
        const free = untouched
          ? away.free
          : carryRect(window.free, areaOf(main), areaOf(screen), window.limits);
        return [window.id, { ...rest, rect: free, free }];
      }
      return [window.id, rest];
    }),
  );
  let next: DesktopState = {
    ...state,
    windows,
    spaces: state.spaces.map((space) => {
      if (!ids.has(space.id)) return space;
      const { origin: _origin, ...rest } = space;
      return { ...rename(rest, space.row, screen.id), row: screen.id };
    }),
  };
  if (!state.settings.separate) return next;
  if (!spacesOf(next, screen.id).some(({ kind }) => kind === 'desktop')) {
    [next] = newSpace(next, { row: screen.id });
  }
  const [first] = spacesOf(next, screen.id);
  if (first) next = { ...next, current: { ...next.current, [screen.id]: first.id } };
  // Where the space in view has gone back, the row it leaves shows its first one.
  for (const [row, id] of Object.entries(next.current)) {
    const there = spacesOf(next, row);
    if (there.some((space) => space.id === id) || !there[0]) continue;
    next = { ...next, current: { ...next.current, [row]: there[0].id } };
  }
  return next;
}

/** Moves a window that was whole between the sides of the screen out from under a dock there. */
function clearOfSides(rect: Rect, old: Rect, now: Rect): Rect {
  if (rect.x < old.x || rect.x + rect.width > old.x + old.width) return rect;
  const x = Math.max(now.x, Math.min(rect.x, now.x + now.width - rect.width));
  return x === rect.x ? rect : { ...rect, x };
}

/** The same windows on screens that have moved, changed their size, or gained a dock. */
function adjust(state: DesktopState, before: DesktopState): DesktopState {
  const windows = Object.fromEntries(
    Object.values(state.windows).map((window): [number, ModelWindow] => {
      const old = screenOf(before, window);
      const now = screenById(state, old.id);
      if (!now || (sameRect(old.frame, now.frame) && sameRect(areaOf(old), areaOf(now)))) {
        return [window.id, window];
      }
      if (sameRect(old.frame, now.frame)) {
        const beside = (rect: Rect): Rect => clearOfSides(rect, areaOf(old), areaOf(now));
        return [window.id, { ...window, rect: beside(window.rect), free: beside(window.free) }];
      }
      const carry = (rect: typeof window.rect) =>
        carryRect(rect, areaOf(old), areaOf(now), window.limits);
      return [window.id, { ...window, rect: carry(window.rect), free: carry(window.free) }];
    }),
  );
  return { ...state, windows };
}

const sameScreen = (a: Screen, b: Screen): boolean =>
  a.id === b.id &&
  a.scale === b.scale &&
  sameRect(a.frame, b.frame) &&
  a.insets.top === b.insets.top &&
  a.insets.right === b.insets.right &&
  a.insets.bottom === b.insets.bottom &&
  a.insets.left === b.insets.left;

/** Takes in what screens there are now. The first one is the main screen. */
export function setScreens(state: DesktopState, screens: readonly Screen[]): DesktopState {
  const [main] = screens;
  if (!main) return state;
  if (
    state.screens.length === screens.length &&
    state.screens.every((each, index) => sameScreen(each, screens[index]!))
  ) {
    return state;
  }
  const ids = new Set(screens.map(({ id }) => id));
  const old = new Set(state.screens.map(({ id }) => id));
  const gone = state.screens.filter(({ id }) => !ids.has(id));
  const added = screens.filter(({ id }) => !old.has(id));
  // A desktop always has a screen, so the new ones come first when all others go.
  let next = adjust({ ...state, screens: [...screens, ...gone] }, state);
  for (const screen of added) next = enter(next, screen);
  for (const screen of gone) next = leave(next, screen, main);
  next = { ...next, screens, screen: ids.has(next.screen) ? next.screen : main.id };
  return arrange(next);
}

/** Lets each screen change its desktops by itself, or all of them together. */
export function setSeparate(state: DesktopState, on: boolean): DesktopState {
  if (state.settings.separate === on) return state;
  const main = mainScreen(state);
  const settings = { ...state.settings, separate: on };
  // Tiles belong to a row; they are made anew where they are wanted.
  const tiled = state.spaces.filter((space) => space.tiled).map(({ id }) => id);
  let next = tiled.reduce((made, id) => setTiled(made, id, false), state);
  if (!on) {
    const current = state.current[state.screen] ?? next.spaces[0]?.id ?? '';
    next = {
      ...next,
      settings,
      spaces: next.spaces.map((space) => ({ ...space, row: ROW })),
      current: { [ROW]: current },
    };
  } else {
    const current = state.current[ROW] ?? '';
    next = {
      ...next,
      settings,
      spaces: next.spaces.map((space) => {
        // Full screen stays where it is; the desktops go to the main screen.
        const [on = main.id] = space.kind === 'full' ? Object.keys(space.tiles) : [];
        return { ...space, row: on };
      }),
      current: { [main.id]: current },
    };
    const spots = new Map(
      Object.values(state.windows).map((window) => [window.id, screenOf(state, window).id]),
    );
    for (const { id: row } of state.screens) {
      const there = spacesOf(next, row);
      let home = there.find(({ kind }) => kind === 'desktop')?.id;
      if (home === undefined) [next, home] = newSpace(next, { row });
      const seen = spacesOf(next, row).some(({ id }) => id === next.current[row]);
      if (!seen) next = { ...next, current: { ...next.current, [row]: home } };
      if (row === main.id) continue;
      const target = home;
      next = {
        ...next,
        windows: Object.fromEntries(
          Object.values(next.windows).map((window): [number, ModelWindow] => {
            const kind = next.spaces.find(({ id }) => id === window.space)?.kind;
            return [
              window.id,
              kind === 'desktop' && spots.get(window.id) === row
                ? { ...window, space: target }
                : window,
            ];
          }),
        ),
      };
    }
  }
  return arrange(tiled.reduce((made, id) => setTiled(made, id, true), next));
}
