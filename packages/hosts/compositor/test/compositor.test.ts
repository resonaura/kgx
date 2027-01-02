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

  it('leaves moving to the shell while somebody listens, and tells what is held', () => {
    const { renderer, sent, tell } = engine();
    const compositor = createCompositor(renderer);
    const heard = vi.fn();
    const leave = compositor.wishes?.(heard);
    expect(sent).toEqual([{ type: 'holds', on: true }]);
    const held = { window: 3, from: [10, 20], to: [14.5, 26], alt: true, meta: false };
    tell({ hold: 'move', edges: [false, true, true, false], ...held });
    tell({ hold: 'end', edges: [false, false, false, false], ...held });
    tell({ maximize: true, window: 3 });
    const wish = {
      type: 'hold',
      window: 3,
      from: { x: 10, y: 20 },
      to: { x: 14.5, y: 26 },
      alt: true,
      meta: false,
    };
    expect(heard.mock.calls.flat()).toEqual([
      { ...wish, phase: 'move', edge: 'ne' },
      { ...wish, phase: 'end', edge: null },
      { type: 'fill', window: 3, on: true },
    ]);
    expect(() => tell({ hold: 'move', ...held, to: ['a', 1] })).toThrow(TypeError);
    tell({ files: 'end', paths: ['/a b', 7], to: [3, 4] });
    expect(heard.mock.lastCall).toEqual([
      { type: 'files', phase: 'end', paths: ['/a b'], to: { x: 3, y: 4 } },
    ]);
    leave?.();
    expect(sent.at(-1)).toEqual({ type: 'holds', on: false });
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

it('decodes DRM outputs, lock state, captures, and dispatches native DRM commands', () => {
  const { renderer, sent, tell } = engine();
  const compositor = createCompositor(renderer);
  tell({
    backend: 'drm',
    socket: '/run/user/1000/wayland-1',
    locked: true,
    outputs: [
      {
        name: 'eDP-1',
        identity: 'BOE NV133QUM 001',
        make: 'BOE',
        model: 'NV133QUM',
        serial: '001',
        x: 0,
        y: 0,
        width: 1280,
        height: 800,
        scale: 2,
        transform: 'normal',
        dpms: true,
        virtual: false,
        currentMode: { width: 2560, height: 1600, refreshMhz: 60000, preferred: true },
        modes: [{ width: 2560, height: 1600, refreshMhz: 60000, preferred: true }],
      },
    ],
    captures: [
      {
        id: 'cast-1',
        output: 'VIRTUAL-1',
        socket: '/run/user/1000/kgx-capture-1-cast-1.sock',
        width: 1920,
        height: 1080,
        fps: 30,
        pixelFormat: 'bgra',
      },
    ],
    windows: [],
  });
  expect(compositor.state()).toMatchObject({
    backend: 'drm',
    locked: true,
    outputs: [{ name: 'eDP-1', scale: 2, width: 1280, height: 800 }],
    captures: [{ id: 'cast-1', output: 'VIRTUAL-1', pixelFormat: 'bgra' }],
  });

  compositor.configureOutput?.({
    name: 'eDP-1',
    width: 2560,
    height: 1600,
    refreshMhz: 60000,
    scale: 2,
    transform: 'normal',
    dpms: true,
  });
  compositor.createVirtualOutput?.({ id: 'VIRTUAL-1', width: 1920, height: 1080 });
  compositor.configureInput?.({
    naturalScroll: true,
    tapToClick: true,
    tapAndDrag: true,
    tapDragLock: false,
    edgeScroll: true,
    accelFlat: false,
    leftHanded: false,
    mouseNaturalScroll: false,
    mouseScrollFactor: 1.5,
    mouseAccelSpeed: 0.2,
    mouseAccelFlat: true,
    mouseLeftHanded: true,
    mouseMiddleEmulation: true,
    doubleClickMs: 420.4,
    keyboardLayout: 'us,ua',
  });
  compositor.lockSession?.(true);
  compositor.startCapture?.({ id: 'cast-1', output: 'VIRTUAL-1', fps: 30 });
  compositor.stopCapture?.('cast-1');
  compositor.removeVirtualOutput?.('VIRTUAL-1');

  expect(sent).toEqual([
    {
      type: 'configure-output',
      name: 'eDP-1',
      width: 2560,
      height: 1600,
      refreshMhz: 60000,
      scale: 2,
      transform: 'normal',
      dpms: true,
    },
    { type: 'create-virtual-output', id: 'VIRTUAL-1', width: 1920, height: 1080 },
    {
      type: 'configure-input',
      naturalScroll: true,
      tapToClick: true,
      tapAndDrag: true,
      tapDragLock: false,
      edgeScroll: true,
      accelFlat: false,
      leftHanded: false,
      mouseNaturalScroll: false,
      mouseScrollFactor: 1.5,
      mouseAccelSpeed: 0.2,
      mouseAccelFlat: true,
      mouseLeftHanded: true,
      mouseMiddleEmulation: true,
      doubleClickMs: 420,
      keyboardLayout: 'us,ua',
    },
    { type: 'lock', locked: true },
    { type: 'start-capture', id: 'cast-1', output: 'VIRTUAL-1', fps: 30 },
    { type: 'stop-capture', id: 'cast-1' },
    { type: 'remove-virtual-output', name: 'VIRTUAL-1' },
  ]);
  compositor.stop();
});

it('handles lazy remote clipboard offers, pull-on-paste requests, and remote snapshot flags', () => {
  const { renderer, sent, tell } = engine();
  const compositor = createCompositor(renderer);
  const pulls = vi.fn();
  const stopPulls = compositor.clipboardPulls?.(pulls);

  compositor.offerRemoteClipboard?.({
    offerId: 'offer-42',
    peerId: 'iphone-andrii',
    mimeTypes: ['text/plain;charset=utf-8', 'image/png'],
  });
  tell({
    clipboard: {
      sequence: 9,
      kind: 'text',
      text: 'hello',
      mimeTypes: ['text/plain;charset=utf-8', 'image/png'],
      remote: true,
    },
    windows: [],
  });
  expect(compositor.state().clipboard).toMatchObject({
    sequence: 9,
    kind: 'text',
    text: 'hello',
    remote: true,
  });

  tell({
    clipboardPull: 7,
    offerId: 'offer-42',
    peerId: 'iphone-andrii',
    mime: 'text/plain;charset=utf-8',
  });
  expect(pulls).toHaveBeenCalledWith({
    type: 'clipboard-pull',
    requestId: 7,
    offerId: 'offer-42',
    peerId: 'iphone-andrii',
    mime: 'text/plain;charset=utf-8',
  });

  compositor.resolveRemoteClipboard?.(7, 'aGVsbG8=');

  expect(sent).toEqual([
    {
      type: 'offer-remote-clipboard',
      offerId: 'offer-42',
      peerId: 'iphone-andrii',
      mimeTypes: ['text/plain;charset=utf-8', 'image/png'],
    },
    {
      type: 'resolve-remote-clipboard',
      requestId: 7,
      bytesBase64: 'aGVsbG8=',
    },
  ]);
  stopPulls?.();
  compositor.stop();
});
