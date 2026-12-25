/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { ClientWindowState, CompositorState, Rect, ShortcutEvent } from '@kgx/spaces';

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
  };
}

/** Reads what `@kgx/native` reports: the state, or a key of the shell. */
export function parseReport(json: string): CompositorState | ShortcutEvent {
  const value: unknown = JSON.parse(json);
  if (!isFields(value)) throw new TypeError('The compositor sent something else than its state.');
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
