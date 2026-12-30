/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  ClientWindowState,
  Compositor,
  CompositorState,
  DesktopGesture,
  ShortcutEvent,
  WindowWish,
} from './port.js';

/** A window of the stand-in. */
export type FakeWindow = Partial<Omit<ClientWindowState, 'id'>>;

export interface FakeCompositor extends Compositor {
  /** A program opens a window, in front and with the keyboard. */
  readonly open: (window?: FakeWindow) => number;
  /** A program changes its window. */
  readonly change: (id: number, window: Partial<Omit<ClientWindowState, 'id'>>) => void;
  /** The person presses a key that the shell has kept. Says whether it was one. */
  readonly press: (shortcut: string) => boolean;
  readonly gesture: (event: DesktopGesture) => void;
  /** A program asks for something for its window. */
  readonly wish: (wish: WindowWish) => void;
  readonly release: () => void;
}

/**
 * A compositor without programs, for developing and testing a shell on any system. Its windows do
 * at once what they are asked.
 */
export function createFakeCompositor(screen: { width: number; height: number }): FakeCompositor {
  let state: CompositorState = { socket: 'wayland-fake', windows: [] };
  let next = 1;
  const places = new Map<number, Pick<ClientWindowState, 'x' | 'y' | 'width' | 'height'>>();
  const listeners = new Set<() => void>();
  const gestures = new Set<(event: DesktopGesture) => void>();
  const wishes = new Set<(wish: WindowWish) => void>();
  const keys = new Map<(event: ShortcutEvent) => void, readonly string[]>();

  const set = (windows: readonly ClientWindowState[]): void => {
    state = { ...state, windows };
    for (const listener of listeners) listener();
  };
  const change: FakeCompositor['change'] = (id, changed) => {
    if (!state.windows.some((window) => window.id === id)) return;
    set(state.windows.map((window) => (window.id === id ? { ...window, ...changed } : window)));
  };
  const find = (id: number) => state.windows.find((window) => window.id === id);
  const focus = (id: number): void => {
    const window = find(id);
    if (!window) return;
    set([
      ...state.windows
        .filter((other) => other !== window)
        .map((other) => (other.focused ? { ...other, focused: false } : other)),
      { ...window, focused: true, minimized: false },
    ]);
  };

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open: (window = {}) => {
      const id = next;
      next += 1;
      set([
        ...state.windows,
        {
          kind: 'wayland',
          x: 0,
          y: 0,
          width: 640,
          height: 400,
          focused: false,
          minimized: false,
          maximized: false,
          fullscreen: false,
          wantsFrame: true,
          ...window,
          id,
        },
      ]);
      focus(id);
      return id;
    },
    change,
    place: (id, x, y) => {
      const rx = Math.round(x);
      const ry = Math.round(y);
      const current = find(id);
      if (!current || (current.x === rx && current.y === ry)) return;
      change(id, { x: rx, y: ry });
    },
    resize: (id, width, height) => {
      const rw = Math.max(1, Math.round(width));
      const rh = Math.max(1, Math.round(height));
      const current = find(id);
      if (!current || (current.width === rw && current.height === rh)) return;
      change(id, { width: rw, height: rh });
    },
    focus,
    blur: (id) => change(id, { focused: false }),
    maximize: (id, on) => {
      const window = find(id);
      if (!window || window.maximized === on) return;
      if (on) {
        const { x, y, width, height } = window;
        places.set(id, { x, y, width, height });
        change(id, { maximized: true, x: 0, y: 0, ...screen });
      } else change(id, { maximized: false, ...places.get(id) });
    },
    minimize: (id) => change(id, { minimized: true, focused: false }),
    close: (id) => {
      places.delete(id);
      set(state.windows.filter((window) => window.id !== id));
    },
    gestures: (listener) => {
      gestures.add(listener);
      return () => gestures.delete(listener);
    },
    wishes: (listener) => {
      wishes.add(listener);
      return () => wishes.delete(listener);
    },
    wish: (wish) => {
      for (const listener of wishes) listener(wish);
    },
    gesture: (event) => {
      for (const listener of gestures) listener(event);
    },
    shortcuts: (wanted, listener) => {
      keys.set(listener, wanted);
      return () => keys.delete(listener);
    },
    press: (shortcut) => {
      const mine = [...keys].filter(([, wanted]) => wanted.includes(shortcut));
      for (const [listener] of mine) listener({ type: 'pressed', shortcut });
      return mine.length > 0;
    },
    release: () => {
      const snapshot = [...keys.keys()];
      for (const listener of snapshot) listener({ type: 'released' });
    },
    stop: () => set([]),
  };
}
