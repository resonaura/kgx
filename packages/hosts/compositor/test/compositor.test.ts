/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { createFakeCompositor } from '../src/fake.js';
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
    expect(sent).toEqual([
      { type: 'place', window: 3, x: 10, y: -3 },
      { type: 'resize', window: 3, width: 1, height: 100 },
      { type: 'maximize', window: 3, on: true },
    ]);
    compositor.stop();
    compositor.stop();
    compositor.close(3);
    expect(sent).toHaveLength(3);
    expect(renderer.stopCompositor).toHaveBeenCalledTimes(1);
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

describe('createFakeCompositor', () => {
  it('has windows that do what they are asked', () => {
    const compositor = createFakeCompositor({ width: 1000, height: 700 });
    const first = compositor.open({ title: 'One', width: 300, height: 200 });
    const second = compositor.open({ title: 'Two' });
    const window = (id: number) => compositor.state().windows.find((entry) => entry.id === id);
    expect(window(first)?.focused).toBe(false);
    compositor.minimize(second);
    compositor.focus(first);
    expect(compositor.state().windows.map(({ id }) => id)).toEqual([second, first]);
    compositor.place(first, 5, 6);
    compositor.maximize(first, true);
    expect(window(first)).toMatchObject({ x: 0, width: 1000, height: 700 });
    compositor.maximize(first, false);
    expect(window(first)).toMatchObject({ x: 5, y: 6, width: 300, height: 200 });
    compositor.focus(second);
    expect(window(second)).toMatchObject({ minimized: false, focused: true });
    compositor.close(second);
    expect(window(second)).toBeUndefined();
  });
});
