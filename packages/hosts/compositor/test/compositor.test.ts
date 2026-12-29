/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { createCompositor, type CompositorRenderer } from '../src/index.js';

/** The engine as far as this package sees it. */
function engine(has = true) {
  const sent: unknown[] = [];
  let report: (json: string) => void = () => {};
  const renderer: CompositorRenderer = {
    hasCompositor: () => has,
    startCompositor: vi.fn((callback: (json: string) => void) => {
      report = callback;
    }),
    sendCompositorCommand: (json) => sent.push(JSON.parse(json)),
    stopCompositor: vi.fn(),
  };
  return { renderer, sent, tell: (value: unknown) => report(JSON.stringify(value)) };
}

const WINDOW = {
  id: 3,
  kind: 'x11',
  title: null,
  appId: 'xterm',
  x: 10,
  y: 20,
  width: 300,
  height: 200,
  focused: true,
  minimized: false,
  maximized: false,
  fullscreen: false,
  wantsFrame: true,
};

describe('createCompositor', () => {
  it('refuses a build of the engine without it', () => {
    expect(() => createCompositor(engine(false).renderer)).toThrow('needs Linux');
  });

  it('tells the state that the engine reports', () => {
    const { renderer, tell } = engine();
    const compositor = createCompositor(renderer, { x11: false });
    expect(renderer.startCompositor).toHaveBeenCalledWith(expect.any(Function), false);
    const heard = vi.fn();
    const leave = compositor.subscribe(heard);
    tell({ socket: '/run/wayland-1', display: 2, error: null, windows: [WINDOW] });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(compositor.state()).toMatchObject({ socket: '/run/wayland-1', display: 2 });
    expect(compositor.state().windows[0]).toMatchObject({ id: 3, kind: 'x11', appId: 'xterm' });
    expect(compositor.state().windows[0]?.title).toBeUndefined();
    leave();
    tell({ error: 'gone', windows: [] });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(compositor.state().error).toBe('gone');
    expect(() => tell({ windows: [{ id: 'x' }] })).toThrow(TypeError);
  });

  it('sends whole points, and nothing once it has stopped', () => {
    const { renderer, sent } = engine();
    const compositor = createCompositor(renderer);
    compositor.place(3, 10.4, -2.6);
    compositor.resize(3, 0, 99.5);
    compositor.maximize(3, true);
    compositor.setDecorationPolicy?.('force-server');
    const frame = { x: 0.4, y: -10, width: 640, height: 0 };
    compositor.placeScreens?.([{ id: 'DP-1', frame }]);
    expect(sent).toEqual([
      { type: 'place', window: 3, x: 10, y: -3 },
      { type: 'resize', window: 3, width: 1, height: 100 },
      { type: 'maximize', window: 3, on: true },
      { type: 'decorations', policy: 'force-server' },
      { type: 'screens', screens: [{ name: 'DP-1', x: 0, y: -10, width: 640, height: 1 }] },
    ]);
    compositor.stop();
    compositor.stop();
    compositor.close(3);
    expect(sent).toHaveLength(5);
    expect(renderer.stopCompositor).toHaveBeenCalledTimes(1);
  });

  it('decodes x11WindowId and appMenu metadata from compositor window reports', () => {
    const { renderer, tell } = engine();
    const compositor = createCompositor(renderer);
    tell({
      socket: '/run/wayland-1',
      display: 1,
      windows: [
        {
          ...WINDOW,
          x11WindowId: 12345,
          appMenu: {
            kind: 'gtk',
            service: ':1.55',
            path: '/org/app/menus/menubar',
            appPath: '/org/app',
            windowPath: '/org/app/window/1',
          },
        },
      ],
    });
    expect(compositor.state().windows[0]).toMatchObject({
      id: 3,
      x11WindowId: 12345,
      appMenu: {
        kind: 'gtk',
        service: ':1.55',
        path: '/org/app/menus/menubar',
        appPath: '/org/app',
        windowPath: '/org/app/window/1',
      },
    });
  });

  it('keeps the keys of all listeners and tells each its own', () => {
    const { renderer, sent, tell } = engine();
    const compositor = createCompositor(renderer);
    const [one, two] = [vi.fn(), vi.fn()];
    compositor.shortcuts(['alt-tab'], one);
    const leave = compositor.shortcuts(['alt-tab', 'super-space'], two);
    expect(sent.at(-1)).toEqual({ type: 'shortcuts', keys: ['alt-tab', 'super-space'] });
    tell({ shortcut: 'super-space' });
    expect(one).not.toHaveBeenCalled();
    expect(two).toHaveBeenCalledWith({ type: 'pressed', shortcut: 'super-space' });
    tell({ released: true });
    expect(one).toHaveBeenCalledWith({ type: 'released' });
    leave();
    expect(sent.at(-1)).toEqual({ type: 'shortcuts', keys: ['alt-tab'] });
  });
});

it('routes live gestures apart from state changes and shortcuts', () => {
  const { renderer, tell } = engine();
  const compositor = createCompositor(renderer);
  const receive = vi.fn(),
    change = vi.fn();
  compositor.subscribe(change);
  const stop = compositor.gestures?.(receive);
  tell({ gesture: 'begin' });
  tell({ gesture: 'swipe', x: 6, y: -21 });
  tell({ gesture: 'cancel' });
  expect(receive.mock.calls).toEqual([
    [{ type: 'begin' }],
    [{ type: 'swipe', x: 6, y: -21 }],
    [{ type: 'cancel' }],
  ]);
  expect(change).not.toHaveBeenCalled();
  expect(() => tell({ gesture: 'pinch', scale: -1 })).toThrow();
  stop?.();
  tell({ gesture: 'end' });
  expect(receive).toHaveBeenCalledTimes(3);
  compositor.stop();
});
