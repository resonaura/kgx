/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createDesktop, spaceById } from './state.js';
import {
  EVERYWHERE,
  type DesktopSettings,
  type DesktopState,
  type Rect,
  type SavedWindow,
  type Screen,
  type Space,
  type Zone,
} from './types.js';

const VERSION = 2;
/** What every desktop of version 1 had between its windows, unless the person chose otherwise. */
const OLD_GAP = 8;

/** What a shell keeps for the next session, as JSON. */
export function saveDesktop(state: DesktopState): string {
  const homes = new Map(Object.values(state.windows).map((window) => [window.id, window]));
  const windows = state.order.flatMap((id): SavedWindow[] => {
    const window = homes.get(id);
    if (!window || window.parent !== undefined) return [];
    const { app, title, rect, free, zone, floating, minimized } = window;
    const full = spaceById(state, window.space)?.kind === 'full';
    const space = full ? (window.home ?? '') : window.space;
    return [{ app, title, space, rect: full ? free : rect, free, zone, floating, minimized, full }];
  });
  const { settings, assigned, nextSpace } = state;
  const spaces = state.spaces
    .filter(({ kind }) => kind === 'desktop')
    .map(({ id, name, row, tiled, wallpaper, origin }) => ({
      id,
      name,
      row,
      tiled,
      wallpaper,
      origin,
    }));
  const current = Object.fromEntries(
    Object.entries(state.current).map(([row, id]) => {
      const space = spaceById(state, id);
      const home = Object.values(state.windows).find((window) => window.space === id)?.home;
      return [row, space?.kind === 'full' ? (home ?? id) : id];
    }),
  );
  return JSON.stringify({
    version: VERSION,
    spaces,
    current,
    settings,
    assigned,
    nextSpace,
    windows: [...windows, ...state.saved],
  });
}

type Fields = Readonly<Record<string, unknown>>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const optional = (value: unknown): string | undefined => (isText(value) ? value : undefined);
const list = (value: unknown): readonly Fields[] =>
  Array.isArray(value) ? value.filter(isFields) : [];

function rectOf(value: unknown): Rect | null {
  if (!isFields(value)) return null;
  const { x, y, width, height } = value;
  const good = [x, y, width, height].every((field) => Number.isFinite(field));
  return good ? { x: Number(x), y: Number(y), width: Number(width), height: Number(height) } : null;
}

const ZONES: ReadonlySet<unknown> = new Set<Zone>([
  'fill',
  'center',
  'part',
  'left',
  'right',
  'top',
  'bottom',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
]);
const isZone = (value: unknown): value is Zone => ZONES.has(value);

function settingsOf(value: unknown, version: unknown): Partial<DesktopSettings> {
  if (!isFields(value)) return {};
  const { separate, edges, bar, held, follow, magnetic } = value;
  // Windows now meet the edges, so the old default goes. A gap that somebody chose stays.
  const gap = version === 1 && value.gap === OLD_GAP ? undefined : value.gap;
  return {
    ...(typeof separate === 'boolean' ? { separate } : {}),
    ...(typeof gap === 'number' && gap >= 0 && gap <= 64 ? { gap } : {}),
    ...(typeof edges === 'boolean' ? { edges } : {}),
    ...(typeof follow === 'boolean' ? { follow } : {}),
    ...(typeof magnetic === 'boolean' ? { magnetic } : {}),
    ...(typeof bar === 'boolean' ? { bar } : {}),
    ...(typeof held === 'boolean' ? { held } : {}),
  };
}

/**
 * The desktops of the last session. Its windows wait in `saved` until their programs open them.
 * Text that is not what `saveDesktop` writes gives a new desktop.
 */
export function loadDesktop(json: string, screens: readonly Screen[]): DesktopState {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return createDesktop(screens);
  }
  if (!isFields(value) || (value.version !== 1 && value.version !== VERSION))
    return createDesktop(screens);
  const fresh = createDesktop(screens, settingsOf(value.settings, value.version));
  const rows = new Set(Object.keys(fresh.current));
  const [main = ''] = rows;
  const spaces = list(value.spaces).flatMap((space): Space[] => {
    if (!isText(space.id) || !/^space-\d{1,9}$/.test(space.id) || !isText(space.row)) return [];
    // A screen that is not there lends its desktops to the main one, and gets them back.
    const here = rows.has(space.row);
    const origin = here ? undefined : (optional(space.origin) ?? space.row);
    return [
      {
        id: space.id,
        name: optional(space.name),
        row: here ? space.row : main,
        kind: 'desktop',
        tiled: space.tiled === true,
        tiles: {},
        wallpaper: optional(space.wallpaper),
        ...(origin === undefined ? {} : { origin }),
      },
    ];
  });
  const unique = [...new Map(spaces.map((space) => [space.id, space])).values()];
  const taken = unique.map(({ id }) => Number(id.slice('space-'.length)));
  let nextSpace = Math.max(0, ...taken) + 1;
  const current: Record<string, string> = {};
  const wanted = isFields(value.current) ? value.current : {};
  for (const row of rows) {
    if (!unique.some((space) => space.row === row)) {
      unique.push({ id: `space-${nextSpace}`, row, kind: 'desktop', tiled: false, tiles: {} });
      nextSpace += 1;
    }
    const mine = unique.filter((space) => space.row === row);
    const seen = mine.find(({ id }) => id === wanted[row]) ?? mine[0];
    if (seen) current[row] = seen.id;
  }
  const known = new Set([EVERYWHERE, ...unique.map(({ id }) => id)]);
  const saved = list(value.windows).flatMap((window): SavedWindow[] => {
    const [rect, free] = [rectOf(window.rect), rectOf(window.free)];
    if (!isText(window.app) || !rect || !free) return [];
    return [
      {
        app: window.app,
        title: optional(window.title) ?? '',
        space:
          isText(window.space) && known.has(window.space) ? window.space : (current[main] ?? ''),
        rect,
        free,
        zone: isZone(window.zone) ? window.zone : null,
        floating: window.floating === true,
        minimized: window.minimized === true,
        full: window.full === true,
      },
    ];
  });
  const assigned = Object.fromEntries(
    Object.entries(isFields(value.assigned) ? value.assigned : {}).filter(
      (entry): entry is [string, string] => isText(entry[1]) && known.has(entry[1]),
    ),
  );
  return { ...fresh, spaces: unique, current, saved, assigned, nextSpace };
}

/** Finds the place that a window had: by program and title, else the program's first one. */
export function claimSaved(
  state: DesktopState,
  app: string,
  title: string,
): readonly [DesktopState, SavedWindow | undefined] {
  const mine = state.saved.filter((window) => window.app === app);
  const found = mine.find((window) => window.title === title) ?? mine[0];
  if (!found) return [state, undefined];
  return [{ ...state, saved: state.saved.filter((window) => window !== found) }, found];
}

/** The programs that had windows, for the shell to start them again. */
export const savedApps = (state: DesktopState): readonly string[] => [
  ...new Set(state.saved.map(({ app }) => app)),
];
