/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  ClientAppMenu,
  ClientWindowState,
  CompositorState,
  DesktopGesture,
  Rect,
  ShortcutEvent,
} from '@kgx/spaces';

type Fields = Readonly<Record<string, unknown>>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The parts of a window that let through what is behind, as `[x, y, width, height]`. */
function partsOf(value: unknown): readonly Rect[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.map((part: unknown): Rect => {
    const numbers = Array.isArray(part) ? part.filter((side) => Number.isFinite(side)) : [];
    const [x, y, width, height] = numbers;
    if (numbers.length !== 4) throw new TypeError('The compositor sent a part without a place.');
    return { x, y, width, height };
  });
}

function appMenuOf(value: unknown): ClientAppMenu | undefined {
  if (!isFields(value)) return undefined;
  const service = typeof value.service === 'string' ? value.service : '';
  const path = typeof value.path === 'string' ? value.path : '';
  if (service === '' || path === '') return undefined;
  const kind = value.kind === 'gtk' ? 'gtk' : 'dbusmenu';
  const appPath =
    typeof value.appPath === 'string' && value.appPath !== '' ? value.appPath : undefined;
  const windowPath =
    typeof value.windowPath === 'string' && value.windowPath !== '' ? value.windowPath : undefined;
  return {
    kind,
    service,
    path,
    ...(appPath === undefined ? {} : { appPath }),
    ...(windowPath === undefined ? {} : { windowPath }),
  };
}

function windowOf(value: unknown): ClientWindowState {
  if (!isFields(value)) throw new TypeError('The compositor sent a window that is none.');
  const number = (key: string): number => {
    const field = value[key];
    if (typeof field === 'number' && Number.isFinite(field)) return field;
    throw new TypeError(`The compositor sent a window without ${key}.`);
  };
  const text = (key: string): string | undefined => {
    const field = value[key];
    return typeof field === 'string' ? field : undefined;
  };
  return {
    id: number('id'),
    kind: value.kind === 'x11' ? 'x11' : 'wayland',
    title: text('title'),
    appId: text('appId'),
    x: number('x'),
    y: number('y'),
    width: number('width'),
    height: number('height'),
    focused: value.focused === true,
    minimized: value.minimized === true,
    maximized: value.maximized === true,
    fullscreen: value.fullscreen === true,
    wantsFrame: value.wantsFrame === true,
    backdrop: partsOf(value.backdrop),
    ...(typeof value.x11WindowId === 'number' && Number.isInteger(value.x11WindowId)
      ? { x11WindowId: value.x11WindowId }
      : {}),
    ...(appMenuOf(value.appMenu) === undefined ? {} : { appMenu: appMenuOf(value.appMenu) }),
  };
}

/** Reads what `@kgx/native` reports: the state, or a key of the shell. */
export function parseReport(json: string): CompositorState | ShortcutEvent | DesktopGesture {
  const value: unknown = JSON.parse(json);
  if (!isFields(value)) throw new TypeError('The compositor sent something else than its state.');
  const { gesture, x, y, scale } = value;
  if (gesture === 'begin' || gesture === 'end' || gesture === 'cancel') return { type: gesture };
  if (
    gesture === 'swipe' &&
    typeof x === 'number' &&
    typeof y === 'number' &&
    Number.isFinite(x) &&
    Number.isFinite(y)
  )
    return { type: gesture, x, y };
  if (gesture === 'pinch' && typeof scale === 'number' && Number.isFinite(scale) && scale > 0)
    return { type: gesture, scale };
  if (typeof value.shortcut === 'string') return { type: 'pressed', shortcut: value.shortcut };
  if (value.released === true) return { type: 'released' };
  if (!Array.isArray(value.windows)) throw new TypeError('The compositor sent no windows.');
  return {
    socket: typeof value.socket === 'string' ? value.socket : undefined,
    display: typeof value.display === 'number' ? value.display : undefined,
    error: typeof value.error === 'string' ? value.error : undefined,
    windows: value.windows.map(windowOf),
  };
}
