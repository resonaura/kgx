/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { parseReport } from './parse.js';
import type { Compositor, CompositorState, DesktopGesture, ShortcutEvent } from '@kgx/spaces';

/** The methods of the `KazumiGXRenderer` of `@kgx/native` that this package needs. */
export interface CompositorRenderer {
  hasCompositor(): boolean;
  startCompositor(callback: (report: string) => void, x11: boolean): void;
  sendCompositorCommand(json: string): void;
  stopCompositor(): void;
}

export interface CompositorOptions {
  /** Runs programs of X11 too, through XWayland. On unless it is false. */
  readonly x11?: boolean;
}

/** Whole points: the compositor places windows on them. */
const whole = (length: number): number => Math.round(length);

/**
 * Starts the compositor inside the window of a renderer that has been initialised. It throws in
 * builds of the engine without it; when it fails later, the state has an `error`.
 */
export function createCompositor(
  renderer: CompositorRenderer,
  { x11 = true }: CompositorOptions = {},
): Compositor {
  if (!renderer.hasCompositor()) {
    throw new Error('This build of @kgx/native has no compositor: it needs Linux.');
  }
  let state: CompositorState = { windows: [] };
  let stopped = false;
  const listeners = new Set<() => void>();
  const gestures = new Set<(event: DesktopGesture) => void>();
  const keys = new Map<(event: ShortcutEvent) => void, readonly string[]>();

  const send = (command: Readonly<Record<string, unknown>>): void => {
    if (!stopped) renderer.sendCompositorCommand(JSON.stringify(command));
  };
  const sendKeys = (): void =>
    send({ type: 'shortcuts', keys: [...new Set([...keys.values()].flat())] });

  renderer.startCompositor((json) => {
    if (stopped) return;
    const report = parseReport(json);
    if (!('type' in report)) {
      state = report;
      for (const listener of listeners) listener();
      return;
    }
    if (report.type !== 'pressed' && report.type !== 'released') {
      for (const listener of gestures) listener(report);
      return;
    }
    // Opening a switcher replaces its subscription during dispatch.
    const matching = [...keys].filter(
      ([, wanted]) => report.type === 'released' || wanted.includes(report.shortcut),
    );
    for (const [listener] of matching) listener(report);
  }, x11);

  return {
    state: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    place: (window, x, y) => send({ type: 'place', window, x: whole(x), y: whole(y) }),
    resize: (window, width, height) =>
      send({
        type: 'resize',
        window,
        width: Math.max(1, whole(width)),
        height: Math.max(1, whole(height)),
      }),
    focus: (window) => send({ type: 'focus', window }),
    blur: (window) => send({ type: 'blur', window }),
    maximize: (window, on) => send({ type: 'maximize', window, on }),
    minimize: (window) => send({ type: 'minimize', window }),
    close: (window) => send({ type: 'close', window }),
    placeScreens: (screens) =>
      send({
        type: 'screens',
        screens: screens.map(({ id, frame }) => ({
          name: id,
          x: whole(frame.x),
          y: whole(frame.y),
          width: Math.max(1, whole(frame.width)),
          height: Math.max(1, whole(frame.height)),
        })),
      }),
    setDecorationPolicy: (policy) => send({ type: 'decorations', policy }),
    gestures: (listener) => {
      gestures.add(listener);
      return () => gestures.delete(listener);
    },
    shortcuts: (wanted, listener) => {
      keys.set(listener, wanted);
      sendKeys();
      return () => {
        if (keys.delete(listener)) sendKeys();
      };
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      listeners.clear();
      keys.clear();
      gestures.clear();
      renderer.stopCompositor();
    },
  };
}
