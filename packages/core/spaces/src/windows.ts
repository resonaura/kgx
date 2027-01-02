/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { areaOf, carryRect, limitSize, onPixels, right, bottom, sameRect } from './geometry.js';
import { claimSaved } from './save.js';
import {
  arrange,
  inView,
  isShown,
  LIMITS,
  mainScreen,
  rowOf,
  screenById,
  screenOf,
  slotsOf,
  spaceById,
  spaceOn,
  spacesOf,
  update,
  updateSpace,
  windowsOf,
  windowsOn,
} from './state.js';
import { addTile, removeTile, tileWindows } from './tiles.js';
import {
  EVERYWHERE,
  type DesktopState,
  type Limits,
  type ModelWindow,
  type Rect,
  type Screen,
} from './types.js';
import { enterFull, leaveFull } from './full.js';

export interface OpenedWindow {
  readonly id: number;
  readonly app: string;
  readonly title?: string;
  readonly width?: number;
  readonly height?: number;
  /** Where the program wants it; without it the shell finds a place. */
  readonly rect?: Rect;
  readonly limits?: Limits;
  readonly resizable?: boolean;
  readonly floating?: boolean;
  readonly dialog?: boolean;
  readonly above?: boolean;
  readonly parent?: number;
}

const STEP = 26;

/** The first window of a screen in its middle, a little high; the next ones a step further. */
function findPlace(
  state: DesktopState,
  screen: Screen,
  app: string,
  size: { readonly width: number; readonly height: number },
  parent: ModelWindow | undefined,
): Rect {
  const area = areaOf(screen);
  const middle = {
    x: Math.round(area.x + (area.width - size.width) / 2),
    y: Math.round(area.y + (area.height - size.height) / 3),
    ...size,
  };
  if (parent) {
    return {
      x: Math.round(parent.rect.x + (parent.rect.width - size.width) / 2),
      y: Math.round(parent.rect.y + Math.min(60, parent.rect.height / 5)),
      ...size,
    };
  }
  const there = windowsOn(state, screen.id).filter(({ zone }) => zone === null);
  const last = there.findLast((window) => window.app === app) ?? there.at(-1);
  if (!last) return middle;
  const next = { x: last.rect.x + STEP, y: last.rect.y + STEP, ...size };
  // A row of windows that has come to the end of the screen begins again at its corner.
  if (right(next) > right(area) || bottom(next) > bottom(area)) {
    const at = (there.length % 6) * STEP;
    return { x: area.x + STEP + at, y: area.y + at, ...size };
  }
  return next;
}

export const isTiled = (state: DesktopState, id: number): boolean =>
  state.spaces.some((space) =>
    Object.values(space.tiles).some((tile) => tileWindows(tile).includes(id)),
  );

/** Puts a window among the tiles of its desktop, if that has them and the window may. */
export function tileWindow(state: DesktopState, id: number, beside: number | null): DesktopState {
  const window = state.windows[id];
  const space = window && spaceById(state, window.space);
  if (!window || !space?.tiled || space.kind !== 'desktop') return state;
  if (window.floating || window.minimized || isTiled(state, id)) return state;
  const screen = screenOf(state, window);
  const slots = slotsOf(state, space, screen);
  const tiles = {
    ...space.tiles,
    [screen.id]: addTile(space.tiles[screen.id], id, beside, slots),
  };
  return arrange(updateSpace(update(state, id, { zone: null }), space.id, { tiles }));
}

/** Takes a window out of the tiles. Its neighbours take its room. */
export function untileWindow(state: DesktopState, id: number): DesktopState {
  const space = state.spaces.find((entry) =>
    Object.values(entry.tiles).some((tile) => tileWindows(tile).includes(id)),
  );
  if (!space) return state;
  const tiles = Object.fromEntries(
    Object.entries(space.tiles).flatMap(([screen, tile]) => {
      const rest = removeTile(tile, id);
      return rest ? [[screen, rest]] : [];
    }),
  );
  return arrange(updateSpace(state, space.id, { tiles }));
}

const toFront = (list: readonly string[], app: string): readonly string[] =>
  list[0] === app ? list : [app, ...list.filter((other) => other !== app)];

/** Puts those that stay in front there; among themselves both kinds keep their order. */
function layered(state: DesktopState): DesktopState {
  const isAbove = (id: number): boolean => state.windows[id]?.above === true;
  const from = state.order.findIndex(isAbove);
  if (from < 0 || state.order.slice(from).every(isAbove)) return state;
  const order = [...state.order.filter((id) => !isAbove(id)), ...state.order.filter(isAbove)];
  return { ...state, order };
}

/** Keeps a window in front of the others, or lets it go back among them. */
export function keepAbove(state: DesktopState, id: number, above: boolean): DesktopState {
  const window = state.windows[id];
  if (!window || (window.above === true) === above) return state;
  return layered(update(state, id, { above }));
}

const GAP = 12;
/** Lays windows from the corner of their screen, down and then to the right. */
export function layInRow(state: DesktopState, ids: readonly number[]): DesktopState {
  const [first] = ids.flatMap((id) => state.windows[id] ?? []);
  if (!first) return state;
  const area = areaOf(screenOf(state, first));
  let next = state;
  let x = area.x + GAP;
  let y = area.y + GAP;
  let widest = 0;
  for (const id of ids) {
    const window = state.windows[id];
    if (!window || window.minimized || window.zone !== null) continue;
    const { width, height } = window.rect;
    if (y + height > bottom(area) && y > area.y + GAP) {
      x += widest + GAP;
      y = area.y + GAP;
      widest = 0;
    }
    // With no more room they begin again at the corner, over the first ones.
    if (x + width > right(area)) x = area.x + GAP;
    const rect = { x, y, width, height };
    next = update(next, id, { rect, free: rect });
    y += height + GAP;
    widest = Math.max(widest, width);
  }
  return next;
}

/** Gives a window the keyboard that is in view already. */
function raise(state: DesktopState, id: number): DesktopState {
  const window = state.windows[id];
  if (!window) return state;
  const family = state.order.filter((other) => state.windows[other]?.parent === id);
  const moved = [id, ...family];
  return layered({
    ...state,
    order: [...state.order.filter((other) => !moved.includes(other)), ...moved],
    focused: family.at(-1) ?? id,
    apps: toFront(state.apps, window.app),
    screen: screenOf(state, window).id,
    bare: false,
  });
}

export function openWindow(state: DesktopState, opened: OpenedWindow): DesktopState {
  const { id, app, title = '', dialog = false, parent } = opened;
  if (state.windows[id]) return state;
  const limits = opened.limits ?? {
    minWidth: Math.min(LIMITS.minWidth, opened.width ?? opened.rect?.width ?? Infinity),
    minHeight: Math.min(LIMITS.minHeight, opened.height ?? opened.rect?.height ?? Infinity),
  };
  const owner = parent === undefined ? undefined : state.windows[parent];
  const fixed = limits.maxWidth === limits.minWidth && limits.maxHeight === limits.minHeight;
  const [claimed, saved] = dialog ? [state, undefined] : claimSaved(state, app, title);
  let next = claimed;

  const wanted = saved?.space ?? owner?.space ?? next.assigned[app];
  const everywhere = wanted === EVERYWHERE;
  const active = screenById(next, next.screen) ?? mainScreen(next);
  let space = everywhere ? undefined : spaceById(next, wanted);
  space ??= spaceOn(next, active.id);
  // Full screen belongs to its own window; a new one opens on a desktop beside it.
  if (space?.kind === 'full' && owner === undefined) {
    const [full] = windowsOf(next, space.id);
    const desktops = spacesOf(next, space.row).filter(({ kind }) => kind === 'desktop');
    space = desktops.find(({ id: desktop }) => desktop === full?.home) ?? desktops[0];
  }
  if (!space) return state;
  const screen = screenById(next, space.row) ?? active;
  const area = areaOf(screen);
  const rawW = opened.width ?? opened.rect?.width ?? 720;
  const rawH = opened.height ?? opened.rect?.height ?? 480;
  let targetW = Math.min(rawW, area.width);
  let targetH = Math.min(rawH, area.height);
  if (
    limits.aspectRatio !== undefined &&
    Number.isFinite(limits.aspectRatio) &&
    limits.aspectRatio > 0 &&
    (rawW > area.width || rawH > area.height)
  ) {
    const scale = Math.min(1, area.width / Math.max(1, rawW), area.height / Math.max(1, rawH));
    targetW = Math.round(rawW * scale);
    targetH = Math.round(rawH * scale);
  }
  const size = limitSize(targetW, targetH, limits);
  const savedRect = saved?.rect;
  const savedMatchesAspect =
    savedRect !== undefined &&
    (limits.aspectRatio === undefined ||
      Math.abs(savedRect.width / Math.max(1, savedRect.height) - limits.aspectRatio) <= 0.05);
  const clampedSaved =
    savedRect && savedMatchesAspect
      ? (() => {
          const outOfBounds =
            savedRect.x < area.x ||
            savedRect.y < area.y ||
            right(savedRect) > right(area) ||
            bottom(savedRect) > bottom(area);
          if (!outOfBounds) return savedRect;
          const fitted = limitSize(
            Math.min(savedRect.width, area.width),
            Math.min(savedRect.height, area.height),
            limits,
          );
          const x = Math.max(area.x, Math.min(savedRect.x, right(area) - fitted.width));
          const y = Math.max(area.y, Math.min(savedRect.y, bottom(area) - fitted.height));
          return { x, y, width: fitted.width, height: fitted.height };
        })()
      : undefined;
  const rect = clampedSaved ?? opened.rect ?? findPlace(next, screen, app, size, owner);
  const window: ModelWindow = {
    id,
    app,
    title,
    rect: onPixels(rect, screen.scale),
    free: saved?.free ?? rect,
    zone: saved?.zone ?? null,
    space: everywhere ? EVERYWHERE : space.id,
    limits,
    resizable: (opened.resizable ?? true) && !fixed,
    floating:
      saved?.floating ?? (opened.floating === true || dialog || fixed || owner !== undefined),
    minimized: saved?.minimized ?? false,
    ...(opened.above ? { above: true } : {}),
    ...(parent === undefined ? {} : { parent }),
  };
  const beside = next.focused;
  next = { ...next, windows: { ...next.windows, [id]: window }, order: [...next.order, id] };
  next = arrange(tileWindow(next, id, beside));
  if (saved?.full) return enterFull(next, id);
  if (saved) {
    // The session comes back as it was, without a jump from desktop to desktop.
    return inView(next, window)
      ? raise(next, id)
      : layered({ ...next, apps: [...new Set([...next.apps, app])] });
  }
  return focusWindow(next, id);
}

/**
 * Gives the keyboard to what is next after a window has gone: another window of the program on
 * this desktop. Without one the program stays in front with its menus.
 */
export function settleFocus(state: DesktopState, app: string): DesktopState {
  const next = state.order.findLast((id) => {
    const window = state.windows[id];
    return window !== undefined && window.app === app && inView(state, window);
  });
  return next === undefined ? { ...state, focused: null } : { ...state, focused: next };
}

export function closeWindow(state: DesktopState, id: number): DesktopState {
  const window = state.windows[id];
  if (!window) return state;
  let next = spaceById(state, window.space)?.kind === 'full' ? leaveFull(state, id, true) : state;
  next = untileWindow(next, id);
  const { [id]: _gone, ...windows } = next.windows;
  next = { ...next, windows, order: next.order.filter((other) => other !== id) };
  return state.focused === id ? settleFocus(next, window.app) : next;
}

/** Brings the desktop of a window into view. */
function reveal(state: DesktopState, window: ModelWindow): DesktopState {
  const space = spaceById(state, window.space);
  if (!space || state.current[space.row] === space.id) return state;
  return { ...state, current: { ...state.current, [space.row]: space.id } };
}

/** Shows a window wherever it is and gives it the keyboard. */
export function focusWindow(state: DesktopState, id: number): DesktopState {
  const window = state.windows[id];
  if (!window) return state;
  let next = state;
  if (state.hidden.includes(window.app)) {
    next = { ...next, hidden: next.hidden.filter((app) => app !== window.app) };
  }
  if (window.minimized) {
    // A minimised window comes to the desktop the person is on.
    const here = spaceOn(next, next.screen);
    const home = spaceById(next, window.space);
    const space = home && here?.kind === 'desktop' && here.id !== home.id ? { space: here.id } : {};
    next = update(next, id, { minimized: false, ...space });
    next = tileWindow(next, id, next.focused);
    if (space.space && home?.row !== here?.row) next = arrange(carry(next, id, here?.row));
  }
  const shown = next.windows[id];
  return shown ? raise(reveal(next, shown), id) : next;
}

function carry(state: DesktopState, id: number, to: string | undefined): DesktopState {
  const window = state.windows[id];
  const screen = to === undefined ? undefined : screenById(state, to);
  if (!window || !screen) return state;
  const from = screenOf({ ...state, spaces: [] }, window);
  const rect = carryRect(window.rect, areaOf(from), areaOf(screen), window.limits);
  return update(state, id, { rect, free: rect });
}

/** Brings a program to the front with all its windows here, or goes to where it has one. */
export function activateApp(
  state: DesktopState,
  app: string,
  { restore = false }: { readonly restore?: boolean } = {},
): DesktopState {
  let next: DesktopState = {
    ...state,
    apps: toFront(state.apps, app),
    hidden: state.hidden.filter((other) => other !== app),
    bare: false,
  };
  const mine = next.order.flatMap((id) => {
    const window = next.windows[id];
    return window?.app === app ? [window] : [];
  });
  const here = mine.filter((window) => inView(next, window));
  const front = here.at(-1);
  if (front) {
    const ids = here.map(({ id }) => id);
    next = { ...next, order: [...next.order.filter((id) => !ids.includes(id)), ...ids] };
    return raise(next, front.id);
  }
  const elsewhere = mine.findLast((window) => isShown(next, window));
  if (elsewhere && next.settings.follow) return focusWindow(next, elsewhere.id);
  const down = restore ? mine.findLast(({ minimized }) => minimized) : undefined;
  if (down) return focusWindow(next, down.id);
  return { ...next, focused: null };
}

export function minimizeWindow(state: DesktopState, id: number): DesktopState {
  const window = state.windows[id];
  if (!window || window.minimized) return state;
  let next = spaceById(state, window.space)?.kind === 'full' ? leaveFull(state, id) : state;
  next = update(untileWindow(next, id), id, { minimized: true });
  return state.focused === id ? settleFocus(next, window.app) : next;
}

export function hideApp(state: DesktopState, app: string): DesktopState {
  if (state.hidden.includes(app)) return state;
  const next = { ...state, hidden: [...state.hidden, app] };
  if (state.apps[0] !== app) return next;
  const other = state.apps.find((entry) => !next.hidden.includes(entry));
  const after = { ...next, apps: [...state.apps.slice(1), app], focused: null };
  return other === undefined ? after : activateApp(after, other);
}

export const hideOthers = (state: DesktopState): DesktopState => ({
  ...state,
  hidden: state.apps.slice(1),
});

export const showAll = (state: DesktopState): DesktopState => ({ ...state, hidden: [] });

/** A program runs, with or without a window. */
export const startApp = (state: DesktopState, app: string): DesktopState => ({
  ...state,
  apps: toFront(state.apps, app),
  focused: state.apps[0] === app ? state.focused : null,
});

/** A program has ended, and its windows with it. */
export function endApp(state: DesktopState, app: string): DesktopState {
  let next = state;
  for (const window of Object.values(state.windows)) {
    if (window.app === app) next = closeWindow(next, window.id);
  }
  const front = next.apps[0] === app;
  next = {
    ...next,
    apps: next.apps.filter((other) => other !== app),
    hidden: next.hidden.filter((other) => other !== app),
  };
  const other = next.apps.find((entry) => !next.hidden.includes(entry));
  return front && other !== undefined ? activateApp(next, other) : next;
}

/** The next window of the program in front, on the desktops in view. */
export function cycleWindow(state: DesktopState, by: 1 | -1): DesktopState {
  const [app] = state.apps;
  const mine = state.order.filter((id) => {
    const window = state.windows[id];
    return window !== undefined && window.app === app && inView(state, window);
  });
  // The one at the back comes to the front, so that each has its turn.
  const next = by === 1 ? mine[0] : mine.at(-2);
  if (next === undefined || mine.length < 2) return state;
  if (by === 1) return raise(state, next);
  const last = mine.at(-1);
  const order = state.order.filter((id) => id !== last);
  return raise(last === undefined ? state : { ...state, order: [last, ...order] }, next);
}

/** What a program tells about its window. */
export function describeWindow(
  state: DesktopState,
  id: number,
  { title, limits }: { readonly title?: string; readonly limits?: Limits },
): DesktopState {
  const window = state.windows[id];
  if (!window) return state;
  const same =
    (title === undefined || title === window.title) &&
    (limits === undefined ||
      (limits.minWidth === window.limits.minWidth &&
        limits.minHeight === window.limits.minHeight &&
        limits.maxWidth === window.limits.maxWidth &&
        limits.maxHeight === window.limits.maxHeight));
  if (same) return state;
  const next = update(state, id, {
    title: title ?? window.title,
    limits: limits ?? window.limits,
  });
  return limits ? arrange(next) : next;
}

/** A program has moved or resized its window by itself. Arranged windows keep their place. */
export function reportRect(state: DesktopState, id: number, rect: Rect): DesktopState {
  const window = state.windows[id];
  if (!window || window.zone !== null || isTiled(state, id) || sameRect(window.rect, rect)) {
    return state;
  }
  return update(state, id, { rect, free: rect });
}

export const frontApp = (state: DesktopState): string | undefined => state.apps[0];

/** The desktop the person is on: that of the screen they last used. */
export const activeRow = (state: DesktopState): string => rowOf(state, state.screen);
